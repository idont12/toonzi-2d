/* Unity export: a .unitypackage (double-click it, or Assets › Import Package) with
     Sprites/       one PNG per layer frame, imported as sprites (pivot on the layer's origin, 100 px = 1 unit),
                    packed together by "<name> Atlas.spriteatlas" (a Sprite Atlas over the folder)
     <name>.prefab  GameObjects for groups, layers (SpriteRenderer, sorting order = layer order),
                    masks (SpriteMask, the layers they mask show inside or outside), rigs (a GameObject per
                    bone, segmented bones are chains), controllers (empty GameObjects), particles (a Particle
                    System that ToonziParticles.cs sets up from the layer's settings) and an Animator
     Animations/    one AnimationClip per chosen screen, all in <name>.controller (one state each)
     <name>.unity   a scene with the prefab and an orthographic camera framing the screen
   Layers that bend with a rig get a SpriteSkin (2D Animation package) driven by the bone GameObjects;
   their sprite bones and weights are set by Editor/StoryboardRigSetup.cs when the package is imported.
   Layers that ride on a bone are children of that bone. All motion is baked frame by frame (a value that jumps holds).
   Controllers have a StoryboardController: the clips already hold what they do, and key its animAt (where they put it);
   moving it away from there adds the change of its grid of poses on top. Change color, Black & white and Rainbow are a
   shader (Toonzi/Sprite FX) whose values ToonziSpriteFX gets from the clips. opt.flat: every screen as a flipbook.
   SB.unity.build(screens, { fps, base, prog }) → { files: [{ name, blob }], warnings } */
'use strict';
(function (SB) {
  const U = SB.util, B = SB.bake, E = SB.engines;
  const te = new TextEncoder();
  const n = v => { if (!isFinite(v)) return v > 0 ? 'Infinity' : '-Infinity'; const r = Math.round(v * 1e6) / 1e6; return Object.is(r, -0) ? '0' : String(r); };
  const ystr = s => /^[\w .()\-]*$/.test(s) && !/^\s|\s$/.test(s) && s !== '' ? s : `'${String(s).replace(/'/g, "''")}'`;
  const goName = s => (String(s).replace(/[\/\\\n\r]/g, ' ').trim() || 'Object').slice(0, 60);
  const fileName = s => (String(s).replace(/[^\w\- ]+/g, ' ').trim().replace(/\s+/g, ' ') || 'Animation').slice(0, 50);

  // ---------- hashes: Unity keys paths and attribute names by CRC-32; GUIDs and file ids are made from the names, so exporting again updates the same assets
  const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
  const crc32 = s => { const b = te.encode(s); let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  async function sha(s) { const d = new Uint8Array(await crypto.subtle.digest('SHA-1', te.encode(s))); return d; }
  const hex = d => [...d].map(x => x.toString(16).padStart(2, '0')).join('');
  async function guidOf(s) { return hex((await sha('sb-guid:' + s)).slice(0, 16)); }
  async function fileIdOf(s) { const d = await sha('sb-fid:' + s); let v = 0n; for (let i = 0; i < 8; i++) v = (v << 8n) | BigInt(d[i]); v = v & ((1n << 62n) - 1n); if (v < 1000000n) v += 1000000n; return v.toString(); }

  // ---------- .unitypackage = a gzipped tar of <guid>/asset, <guid>/asset.meta, <guid>/pathname
  function tar(entries) {
    const blocks = [];
    for (const { name, data } of entries) {
      const h = new Uint8Array(512), put = (s, off, len) => { const b = te.encode(s); h.set(b.slice(0, len), off); };
      put(name, 0, 100); put('0000644\0', 100, 8); put('0000000\0', 108, 8); put('0000000\0', 116, 8);
      put(data.length.toString(8).padStart(11, '0') + '\0', 124, 12); put(Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0', 136, 12);
      h.fill(32, 148, 156); h[156] = 48; put('ustar\0', 257, 6); put('00', 263, 2);
      let sum = 0; for (const x of h) sum += x; put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
      blocks.push(h, data); const pad = (512 - data.length % 512) % 512; if (pad) blocks.push(new Uint8Array(pad));
    }
    blocks.push(new Uint8Array(1024)); return new Blob(blocks);
  }
  async function gzip(blob) {
    if (typeof CompressionStream === 'undefined') throw new Error('This browser can’t write .unitypackage files (no CompressionStream). Try Chrome, Edge, Firefox or Safari 16.4+.');
    return new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  }

  // ---------- meta files
  const META = {
    folder: g => `fileFormatVersion: 2\nguid: ${g}\nfolderAsset: yes\nDefaultImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
    native: (g, main) => `fileFormatVersion: 2\nguid: ${g}\nNativeFormatImporter:\n  externalObjects: {}\n  mainObjectFileID: ${main}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
    prefab: g => `fileFormatVersion: 2\nguid: ${g}\nPrefabImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
    plain: (g, imp) => `fileFormatVersion: 2\nguid: ${g}\n${imp}:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
    script: g => `fileFormatVersion: 2\nguid: ${g}\nMonoImporter:\n  externalObjects: {}\n  serializedVersion: 2\n  defaultReferences: []\n  executionOrder: 0\n  icon: {instanceID: 0}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
    sprite: (g, o) => `fileFormatVersion: 2\nguid: ${g}\n${o.rig ? 'labels:\n- StoryboardRig\n' : ''}TextureImporter:
  internalIDToNameTable: []
  externalObjects: {}
  serializedVersion: 12
  mipmaps:
    mipMapMode: 0
    enableMipMap: 0
    sRGBTexture: 1
    linearTexture: 0
    fadeOut: 0
    borderMipMap: 0
    mipMapsPreserveCoverage: 0
    alphaTestReferenceValue: 0.5
    mipMapFadeDistanceStart: 1
    mipMapFadeDistanceEnd: 3
  bumpmap:
    convertToNormalMap: 0
    externalNormalMap: 0
    heightScale: 0.25
    normalMapFilter: 0
  isReadable: 0
  streamingMipmaps: 0
  streamingMipmapsPriority: 0
  grayScaleToAlpha: 0
  generateCubemap: 6
  cubemapConvolution: 0
  seamlessCubemap: 0
  textureFormat: 1
  maxTextureSize: 2048
  textureSettings:
    serializedVersion: 2
    filterMode: ${o.point ? 0 : 1}
    aniso: 1
    mipBias: 0
    wrapU: 1
    wrapV: 1
    wrapW: 1
  nPOTScale: 0
  lightmap: 0
  compressionQuality: 50
  spriteMode: 1
  spriteExtrude: 1
  spriteMeshType: ${o.rig ? 1 : 0}
  alignment: 9
  spritePivot: {x: ${n(o.px)}, y: ${n(o.py)}}
  spritePixelsToUnits: ${n(o.ppu)}
  spriteBorder: {x: 0, y: 0, z: 0, w: 0}
  spriteGenerateFallbackPhysicsShape: 0
  alphaUsage: 1
  alphaIsTransparency: 1
  spriteTessellationDetail: -1
  textureType: 8
  textureShape: 1
  singleChannelComponent: 0
  maxTextureSizeSet: 0
  compressionQualitySet: 0
  textureFormatSet: 0
  platformSettings:
  - serializedVersion: 3
    buildTarget: DefaultTexturePlatform
    maxTextureSize: 2048
    resizeAlgorithm: 0
    textureFormat: -1
    textureCompression: 0
    compressionQuality: 50
    crunchedCompression: 0
    allowsAlphaSplitting: 0
    overridden: 0
  spriteSheet:
    serializedVersion: 2
    sprites: []
    outline: []
    physicsShape: []
    bones: []
    spriteID: ${o.spriteId}
    internalID: 0
    vertices: []
    indices:
    edges: []
    weights: []
    secondaryTextures: []
  spritePackingTag:
  pSDRemoveMatte: 0
  userData: ${o.rig ? ystr('storyboard-rig:' + JSON.stringify(o.rig)) : ''}
  assetBundleName:
  assetBundleVariant:
`,
  };
  const HEAD = '%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n';
  const NONE = '{fileID: 0}';
  const ref = id => `{fileID: ${id}}`;
  const ext = (fid, guid, type) => `{fileID: ${fid}, guid: ${guid}, type: ${type}}`;

  // ---------- the editor helper (sprite bones and weights) and its assembly
  const RIG_CS = `// Toonzi 2D: gives the exported sprites that bend with a rig their bones and weights.
// The exporter stores them in each sprite's import settings; this applies them once through Unity's
// sprite data API (so they also show in the Skinning Editor), then clears them. Needs 2D Sprite and
// 2D Animation (Window > Package Manager). Run it again from Tools > Toonzi 2D > Set Up Sprite Rigs.
using System;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.U2D.Sprites;
using UnityEngine;
using UnityEngine.U2D;

namespace StoryboardStudio.EditorTools
{
    [Serializable] class RigBone { public string name; public string guid; public float x; public float y; public float angle; public float length; public int parent; }
    [Serializable] class RigData { public RigBone[] bones; public float[] verts; public int[] tris; public int[] edges; public int[] boneIndex; public float[] boneWeight; }

    class StoryboardRigSetup : AssetPostprocessor
    {
        const string Tag = "storyboard-rig:";
        const string Label = "StoryboardRig";

        [InitializeOnLoadMethod]
        static void OnLoad() { EditorApplication.delayCall += ApplyPending; }

        static void OnPostprocessAllAssets(string[] imported, string[] deleted, string[] moved, string[] movedFrom)
        {
            foreach (var p in imported)
            {
                var ti = AssetImporter.GetAtPath(p) as TextureImporter;
                if (ti != null && ti.userData != null && ti.userData.StartsWith(Tag)) { EditorApplication.delayCall -= ApplyPending; EditorApplication.delayCall += ApplyPending; return; }
            }
        }

        [MenuItem("Tools/Toonzi 2D/Set Up Sprite Rigs")]
        static void ApplyPending()
        {
            var factory = new SpriteDataProviderFactories();
            factory.Init();
            foreach (var guid in AssetDatabase.FindAssets("l:" + Label))
            {
                var path = AssetDatabase.GUIDToAssetPath(guid);
                var ti = AssetImporter.GetAtPath(path) as TextureImporter;
                if (ti == null || string.IsNullOrEmpty(ti.userData) || !ti.userData.StartsWith(Tag)) continue;
                try { Apply(factory, ti, JsonUtility.FromJson<RigData>(ti.userData.Substring(Tag.Length))); }
                catch (Exception e) { Debug.LogWarning("Toonzi 2D: couldn't set up the rig of " + path + ": " + e.Message); continue; }
                ti.userData = "";
                ti.SaveAndReimport();
                var asset = AssetDatabase.LoadMainAssetAtPath(path);
                if (asset != null)
                {
                    var labels = new List<string>(AssetDatabase.GetLabels(asset));
                    labels.Remove(Label);
                    AssetDatabase.SetLabels(asset, labels.ToArray());
                }
            }
        }

        static void Apply(SpriteDataProviderFactories factory, TextureImporter ti, RigData d)
        {
            var dp = factory.GetSpriteEditorDataProviderFromObject(ti);
            dp.InitSpriteEditorDataProvider();
            var rects = dp.GetSpriteRects();
            if (rects == null || rects.Length == 0) return;
            var id = rects[0].spriteID;

            var bones = new List<SpriteBone>();
            foreach (var b in d.bones)
                bones.Add(new SpriteBone { name = b.name, guid = b.guid, position = new Vector3(b.x, b.y, 0f), rotation = Quaternion.Euler(0f, 0f, b.angle), length = b.length, parentId = b.parent, color = new Color32(255, 140, 40, 255) });
            dp.GetDataProvider<ISpriteBoneDataProvider>().SetBones(id, bones);

            var mesh = dp.GetDataProvider<ISpriteMeshDataProvider>();
            int count = d.verts.Length / 2;
            var verts = new Vertex2DMetaData[count];
            for (int i = 0; i < count; i++)
            {
                verts[i].position = new Vector2(d.verts[i * 2], d.verts[i * 2 + 1]);
                var w = new BoneWeight();
                w.boneIndex0 = d.boneIndex[i * 4]; w.weight0 = d.boneWeight[i * 4];
                w.boneIndex1 = d.boneIndex[i * 4 + 1]; w.weight1 = d.boneWeight[i * 4 + 1];
                w.boneIndex2 = d.boneIndex[i * 4 + 2]; w.weight2 = d.boneWeight[i * 4 + 2];
                w.boneIndex3 = d.boneIndex[i * 4 + 3]; w.weight3 = d.boneWeight[i * 4 + 3];
                verts[i].boneWeight = w;
            }
            mesh.SetVertices(id, verts);
            mesh.SetIndices(id, d.tris);
            var edges = new Vector2Int[d.edges.Length / 2];
            for (int i = 0; i < edges.Length; i++) edges[i] = new Vector2Int(d.edges[i * 2], d.edges[i * 2 + 1]);
            mesh.SetEdges(id, edges);
            dp.Apply();
        }
    }
}
`;
  /** A controller that drives the rig, in the Scene view and in the game: moving it poses what it drives, like in
      Toonzi 2D. It blends a grid of poses recorded with the controller at each spot of its box (or line). */
  // particles: a Particle System set up from the layer's settings (they are in Toonzi 2D's units: pixels, seconds, degrees)
  const PHYS_CS = `// Toonzi 2D: physics for the engine, set up like the layer's Physics in Toonzi 2D. When the game starts it adds
// a Rigidbody2D and a collider with these values (Export › Physics › Unity physics). Change them here or on the parts it adds.
using UnityEngine;

[DisallowMultipleComponent]
public class ToonziPhysics : MonoBehaviour
{
    [Tooltip("0 a body (falls, bounces, tumbles), 1 a surface (bodies land on it), 2 the screen's edges")] public int mode = 0;
    [Tooltip("Heavier falls faster (x the gravity)")] public float weight = 1f;
    [Tooltip("How hard it is to push (the Rigidbody2D's mass)")] public float mass = 1f;
    [Tooltip("A pushable: still until something hits it")] public bool asleep;
    [Tooltip("Gravity once it moves (off: it only slides)")] public bool falls = true;
    [Range(0f, 1f)] public float bounce = 0.45f;
    [Range(0f, 1f)] public float friction = 0.3f;
    [Tooltip("Air drag: slows it down as it flies")] public float drag = 0.05f;
    [Tooltip("Speed at the start, units a second")] public Vector2 velocity;
    [Tooltip("Spin at the start, degrees a second (counterclockwise)")] public float spin;
    [Tooltip("Toonzi 2D's gravity, pixels a second squared (100 px = 1 unit)")] public float gravity = 1800f;
    [Tooltip("A surface that is animated: it pushes bodies as it moves")] public bool moving;
    [Tooltip("The collision shape, in this object's space")] public Vector2[] points = new Vector2[0];
    [Tooltip("Screen edges: the screen's size in units")] public Vector2 screen = new Vector2(19.2f, 10.8f);
    [Tooltip("Screen edges: walls and a ceiling too (off: only the floor)")] public bool walls;

    const float UNIT = 100f;

    void Awake()
    {
        var mat = new PhysicsMaterial2D(name) { bounciness = bounce, friction = friction };
        if (mode == 2)
        {
            var e = gameObject.AddComponent<EdgeCollider2D>();
            float w = screen.x / 2f, h = screen.y / 2f;
            e.points = walls ? new[] { new Vector2(-w, h), new Vector2(-w, -h), new Vector2(w, -h), new Vector2(w, h), new Vector2(-w, h) } : new[] { new Vector2(-w * 4f, -h), new Vector2(w * 4f, -h) };
            e.sharedMaterial = mat;
            return;
        }
        Collider2D col;
        if (points != null && points.Length >= 3) { var pc = gameObject.AddComponent<PolygonCollider2D>(); pc.points = points; col = pc; }
        else col = gameObject.AddComponent<BoxCollider2D>();
        col.sharedMaterial = mat;
        if (mode == 0)
        {
            var rb = GetComponent<Rigidbody2D>(); if (rb == null) rb = gameObject.AddComponent<Rigidbody2D>();
            rb.bodyType = RigidbodyType2D.Dynamic;
            rb.mass = Mathf.Max(0.01f, mass);
            rb.gravityScale = falls ? gravity * weight / UNIT / Mathf.Max(0.001f, -Physics2D.gravity.y) : 0f;
            if (asleep) { rb.sleepMode = RigidbodySleepMode2D.StartAsleep; }
            rb.sharedMaterial = mat;
            rb.interpolation = RigidbodyInterpolation2D.Interpolate;
#if UNITY_6000_0_OR_NEWER
            rb.linearDamping = drag * 3f; rb.angularDamping = 0.3f; rb.linearVelocity = velocity;
#else
            rb.drag = drag * 3f; rb.angularDrag = 0.3f; rb.velocity = velocity;
#endif
            rb.angularVelocity = spin;
        }
        else if (moving)
        {
            var rb = GetComponent<Rigidbody2D>(); if (rb == null) rb = gameObject.AddComponent<Rigidbody2D>();
            rb.bodyType = RigidbodyType2D.Kinematic;
            rb.useFullKinematicContacts = true;
        }
    }
}
`;
  const PTC_CS = `// Toonzi 2D: particles, set up like the Particles layer they came from.
// The settings are Toonzi 2D's (pixels, seconds, degrees; direction 0 = right, -90 = up) and drive this
// object's Particle System: change them here and it updates, in the editor and in the game.
using UnityEngine;

[ExecuteAlways]
public class ToonziParticles : MonoBehaviour
{
    [Tooltip("Sends out new particles. Key it in an animation to start and stop them: the ones already out finish their life.")] public bool emitting = true;
    public bool burst = false;
    public float rate = 40f;
    public int count = 60;
    public float every = 2f;
    public bool repeat = true;
    public bool prewarm = true;
    [Tooltip("On: each particle flies on by itself from where it was born (a trail). Off: they move with this object.")] public bool worldSpace = false;
    public float life = 1.6f;
    [Range(0f, 0.95f)] public float lifeVariation = 0.3f;
    public float speed = 260f;
    [Range(0f, 1f)] public float speedVariation = 0.3f;
    public float direction = -90f;
    [Range(0f, 180f)] public float spread = 25f;
    public float gravity = 200f;
    public float drag = 0f;
    public float sizeMin = 8f;
    public float sizeMax = 22f;
    public float sizeEnd = 0.2f;
    public Color color = Color.white;
    public Color color2 = Color.white;
    public bool randomColor = false;
    public bool fade = true;
    public bool glow = false;
    [Tooltip("0 dots, 1 soft dots, 2 squares, 3 stars, 4 sparks, 5 rings, 6 pictures")] public int shape = 0;
    public float spin = 0f;
    public float area = 0f;
    [Tooltip("Where they are born: 0 inside a circle (area wide), 1 a point, 2 a line (area long), 3 a ring (the circle's edge), 4 a box (area × areaHeight)")] public int bornOn = 0;
    public float areaHeight = 120f;
    public int seed = 1;
    public int sortingOrder = 0;
    [Tooltip("Pictures side by side (shape 6): each particle shows one of them")] public Texture2D pictures;
    public int pictureCount = 1;
    [Tooltip("Off: each particle picks a picture at random. On: it plays them in order over its life")] public bool picturesInOrder = false;

    const float UNIT = 100f; // pixels per Unity unit, like the sprites
    bool dirty;
    Material mat;
    Texture2D tex;

    void OnEnable() { Apply(); }
    void OnValidate() { dirty = true; }
    void Update()
    {
        if (dirty) { dirty = false; Apply(); }
        var ps = GetComponent<ParticleSystem>(); if (ps == null) return;
        var em = ps.emission; if (em.enabled != emitting) em.enabled = emitting; // the Animator keys "emitting"
    }

    // Born on a line, a ring or in a box: Unity's circle sends them the right way; each new one is then moved to its spot
    ParticleSystem.Particle[] buf;
    void LateUpdate()
    {
        if (bornOn < 2 || area <= 0f) return;
        var ps = GetComponent<ParticleSystem>(); if (ps == null || ps.particleCount == 0) return;
        if (buf == null || buf.Length < ps.main.maxParticles) buf = new ParticleSystem.Particle[ps.main.maxParticles];
        int n = ps.GetParticles(buf); bool moved = false; float dt = Mathf.Max(Time.deltaTime, 0.0001f);
        for (int i = 0; i < n; i++)
        {
            var p = buf[i]; if (p.startLifetime - p.remainingLifetime > dt) continue; // only the ones born this frame
            Vector2 at;
            if (bornOn == 2) at = new Vector2((Random.value - 0.5f) * area, 0f);
            else if (bornOn == 3) { float a = Random.value * Mathf.PI * 2f; at = new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * area / 2f; }
            else at = new Vector2((Random.value - 0.5f) * area, (Random.value - 0.5f) * areaHeight);
            Vector3 d = new Vector3(at.x / UNIT, -at.y / UNIT, 0f); // Toonzi 2D's y points down
            if (ps.main.simulationSpace == ParticleSystemSimulationSpace.World) d = transform.TransformVector(d);
            p.position += d; buf[i] = p; moved = true;
        }
        if (moved) ps.SetParticles(buf, n);
    }

    public void Apply()
    {
        var ps = GetComponent<ParticleSystem>();
        if (ps == null) ps = gameObject.AddComponent<ParticleSystem>();
        ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
        ps.useAutoRandomSeed = false;
        ps.randomSeed = (uint)Mathf.Max(1, seed);

        var main = ps.main;
        main.duration = burst ? Mathf.Max(0.1f, every) : Mathf.Max(1f, life);
        main.loop = !burst || repeat;
        main.prewarm = prewarm && !burst;
        main.playOnAwake = true;
        main.startLifetime = new ParticleSystem.MinMaxCurve(life * (1f - lifeVariation), life);
        main.startSpeed = new ParticleSystem.MinMaxCurve(speed * (1f - speedVariation) / UNIT, speed * (1f + speedVariation) / UNIT);
        main.startSize = new ParticleSystem.MinMaxCurve(sizeMin / UNIT, sizeMax / UNIT);
        bool pics = pictures != null;
        main.startRotation = pics && spin <= 0f ? new ParticleSystem.MinMaxCurve(0f) : new ParticleSystem.MinMaxCurve(-Mathf.PI, Mathf.PI);
        main.startColor = randomColor && !pics ? new ParticleSystem.MinMaxGradient(color, color2) : new ParticleSystem.MinMaxGradient(Color.white);
        main.gravityModifier = gravity / UNIT / Mathf.Max(0.001f, -Physics.gravity.y); // Toonzi 2D's gravity is px/s² down
        main.simulationSpace = worldSpace ? ParticleSystemSimulationSpace.World : ParticleSystemSimulationSpace.Local;
        main.scalingMode = ParticleSystemScalingMode.Hierarchy;
        main.maxParticles = 3000;

        var em = ps.emission;
        em.enabled = emitting;
        if (burst)
        {
            em.rateOverTime = 0f;
            short n = (short)Mathf.Clamp(count, 1, 3000);
            em.SetBursts(new[] { new ParticleSystem.Burst(0f, n, n, repeat ? 0 : 1, Mathf.Max(0.1f, every)) });
        }
        else
        {
            em.rateOverTime = rate;
            em.SetBursts(new ParticleSystem.Burst[0]);
        }

        // a fan in the XY plane: Unity's y points up, so Toonzi 2D's direction turns the other way
        var sh = ps.shape;
        sh.enabled = true;
        sh.shapeType = ParticleSystemShapeType.Circle;
        sh.radius = bornOn == 0 ? Mathf.Max(0.0001f, area / 2f / UNIT) : 0.0001f; // other shapes: placed as they are born (LateUpdate)
        sh.radiusThickness = 1f;
        float a = Mathf.Clamp(spread, 0.01f, 180f);
        sh.arc = a * 2f;
        sh.arcMode = ParticleSystemShapeMultiModeValue.Random;
        sh.rotation = new Vector3(0f, 0f, -direction - a);

        var lv = ps.limitVelocityOverLifetime;
        lv.enabled = drag > 0f;
        lv.drag = drag;
        lv.limit = 100000f;

        var so = ps.sizeOverLifetime;
        so.enabled = true;
        so.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.Linear(0f, 1f, 1f, Mathf.Max(0f, sizeEnd)));

        var co = ps.colorOverLifetime;
        co.enabled = true;
        var g = new Gradient();
        g.SetKeys(randomColor || pics ? new[] { new GradientColorKey(Color.white, 0f), new GradientColorKey(Color.white, 1f) } : new[] { new GradientColorKey(color, 0f), new GradientColorKey(color2, 1f) },
            new[] { new GradientAlphaKey(1f, 0f), new GradientAlphaKey(1f, 0.6f), new GradientAlphaKey(fade ? 0f : 1f, 1f) });
        co.color = new ParticleSystem.MinMaxGradient(g);

        var ro = ps.rotationOverLifetime;
        ro.enabled = spin > 0f;
        ro.z = new ParticleSystem.MinMaxCurve(-spin * Mathf.Deg2Rad, spin * Mathf.Deg2Rad);

        var r = GetComponent<ParticleSystemRenderer>();
        r.sortingOrder = sortingOrder;
        r.renderMode = shape == 4 ? ParticleSystemRenderMode.Stretch : ParticleSystemRenderMode.Billboard;
        if (shape == 4) { r.velocityScale = 0.04f; r.lengthScale = 2f; }
        // pictures: a strip of frames; each particle shows one at random, or plays them in order (the curve runs 0..1 over the strip)
        var ts = ps.textureSheetAnimation;
        ts.enabled = pics && pictureCount > 1;
        if (ts.enabled)
        {
            ts.mode = ParticleSystemAnimationMode.Grid;
            ts.numTilesX = pictureCount;
            ts.numTilesY = 1;
            ts.animation = ParticleSystemAnimationType.WholeSheet;
            ts.cycleCount = 1;
            ts.frameOverTime = picturesInOrder ? new ParticleSystem.MinMaxCurve(1f, AnimationCurve.Linear(0f, 0f, 1f, 1f)) : new ParticleSystem.MinMaxCurve(0f, 0.999f);
        }
        if (!pics && tex == null) tex = MakeTexture(shape);
        Shader s = glow ? (Shader.Find("Legacy Shaders/Particles/Additive") ?? Shader.Find("Mobile/Particles/Additive")) : null;
        if (s == null) s = Shader.Find("Sprites/Default");
        if (mat == null || mat.shader != s) { mat = new Material(s); mat.hideFlags = HideFlags.DontSave; }
        mat.mainTexture = pics ? (Texture)pictures : tex;
        r.sharedMaterial = mat;

        if (Application.isPlaying || ps.main.playOnAwake) ps.Play();
    }

    // one white particle (the colors above tint it)
    Texture2D MakeTexture(int kind)
    {
        const int S = 64;
        var t = new Texture2D(S, S, TextureFormat.RGBA32, false);
        t.hideFlags = HideFlags.DontSave;
        t.wrapMode = TextureWrapMode.Clamp;
        var px = new Color[S * S];
        for (int y = 0; y < S; y++) for (int x = 0; x < S; x++)
        {
            float u = (x + 0.5f) / S * 2f - 1f, v = (y + 0.5f) / S * 2f - 1f, d = Mathf.Sqrt(u * u + v * v), al;
            switch (kind)
            {
                case 1: al = Mathf.Clamp01(1f - d); break;
                case 2: al = 1f; break;
                case 3: al = InStar(u, v) ? 1f : 0f; break;
                case 4: al = Mathf.Clamp01((0.5f - Mathf.Abs(u)) * 8f) * Mathf.Clamp01(1f - d * 0.6f); break;
                case 5: al = Mathf.Clamp01((0.12f - Mathf.Abs(d - 0.86f)) * 30f); break;
                default: al = Mathf.Clamp01((1f - d) * 30f); break;
            }
            px[y * S + x] = new Color(1f, 1f, 1f, al);
        }
        t.SetPixels(px);
        t.Apply();
        return t;
    }
    static bool InStar(float u, float v)
    {
        float ang = Mathf.Atan2(-v, u) + Mathf.PI / 2f, k = Mathf.Repeat(ang, 2f * Mathf.PI / 5f) / (2f * Mathf.PI / 5f);
        float edge = Mathf.Lerp(0.98f, 0.44f, Mathf.Abs(k - 0.5f) < 0.5f ? 1f - Mathf.Abs(k * 2f - 1f) : 0f);
        return Mathf.Sqrt(u * u + v * v) < edge;
    }
}
`;
  const CTRL_CS = `// Toonzi 2D: a controller that drives the rig, in the editor and in the game.
// Move this GameObject (drag it in the Scene view, or set its localPosition from your own scripts) and what
// it drives follows, like in Toonzi 2D. It blends the poses recorded with the controller at each spot of its
// box or line (row by row from the top), after the Animator. The animations already hold what the controller
// does where they put it ("animAt", keyed with it): only moving it away from there changes anything, and
// that change goes on top of the animation (several controllers add up). Drawings it switches (sprites,
// shown or hidden, fading) take the nearest spot. Its box is a gizmo: you see it in the editor only.
using System.Collections.Generic;
using System.Globalization;
using UnityEngine;

[ExecuteAlways]
[DisallowMultipleComponent]
[DefaultExecutionOrder(1000)]
public class StoryboardController : MonoBehaviour
{
    [Tooltip("What this controller moves.")]
    public Transform[] targets;
    [Tooltip("Per target: 1 position, 2 rotation, 4 scale, 16 snaps to the nearest spot (added together; 8 is from older exports).")]
    public int[] parts;
    [Tooltip("x y rotationZ scaleX scaleY per target, for each spot of the grid.")]
    [TextArea(1, 3)] public string poses;
    [Tooltip("Drawings this controller switches.")]
    public SpriteRenderer[] renderers;
    public Sprite[] sprites;
    [Tooltip("Per spot, per renderer: sprite index, alpha, shown (-1 leaves it as it is).")]
    [TextArea(1, 3)] public string looks;
    public int columns = 1;
    public int rows = 1;
    public Vector2 halfSize = Vector2.one;
    public Vector3 rest;
    [Tooltip("Where the playing animation puts this controller (the animations key it): what it does there is already in them.")]
    public Vector3 animAt = new Vector3(float.NaN, float.NaN, 0f);
    [Range(0f, 1f)] public float weight = 1f;

    float[] data, lookData;
    string parsedPoses, parsedLooks;
    // per driven Transform, shared by every controller: what was there before the controllers moved it (base),
    // what they wrote, and each controller's change, so changes add up and never pile up
    struct Change { public Vector3 pos; public float rot; public Vector2 scale; }
    class Shared { public bool has; public Vector3 basePos, wrotePos, baseScale, wroteScale; public float baseRot, wroteRot; public readonly Dictionary<StoryboardController, Change> d = new Dictionary<StoryboardController, Change>(); }
    static readonly Dictionary<Transform, Shared> shared = new Dictionary<Transform, Shared>();
    class LookShared { public bool hasS, hasA, hasOn; public Sprite baseS, wroteS; public float baseA, wroteA; public bool baseOn, wroteOn; }
    static readonly Dictionary<SpriteRenderer, LookShared> lookShared = new Dictionary<SpriteRenderer, LookShared>();

    void LateUpdate() { Apply(); }
    void OnEnable()
    {
#if UNITY_EDITOR
        // In the editor (not playing), Unity only updates when it repaints: follow the controller as you drag it, and on any change
        UnityEditor.EditorApplication.update -= EditorTick; UnityEditor.EditorApplication.update += EditorTick;
#endif
    }
    void OnDisable()
    {
#if UNITY_EDITOR
        UnityEditor.EditorApplication.update -= EditorTick;
#endif
        foreach (var s in shared.Values) s.d.Remove(this);
    }
#if UNITY_EDITOR
    void OnValidate() { parsedPoses = null; parsedLooks = null; if (!Application.isPlaying && isActiveAndEnabled) Apply(); }
    Vector3 lastSeen = new Vector3(float.NaN, 0f, 0f);
    void EditorTick()
    {
        if (this == null || Application.isPlaying || !isActiveAndEnabled) return;
        if (transform.localPosition == lastSeen) return;
        lastSeen = transform.localPosition; Apply();
        UnityEditor.SceneView.RepaintAll();
    }
#endif

    /// <summary>Pose what it drives for where the controller is now (compared with where the animation puts it).</summary>
    public void Apply()
    {
        int cols = Mathf.Max(1, columns), rws = Mathf.Max(1, rows);
        Vector3 at = float.IsNaN(animAt.x) || float.IsNaN(animAt.y) ? rest : animAt;
        Vector2 f = Spot(transform.localPosition, cols, rws), f0 = Spot(at, cols, rws);
        ApplyPoses(cols, rws, f, f0);
        ApplyLooks(cols, rws, f, f0);
    }

    /// <summary>Where p is on the grid of spots (column, row as fractions).</summary>
    Vector2 Spot(Vector3 p, int cols, int rws)
    {
        float u = halfSize.x > 0f ? Mathf.Clamp((p.x - rest.x) / halfSize.x, -1f, 1f) : 0f;
        float v = halfSize.y > 0f ? Mathf.Clamp((rest.y - p.y) / halfSize.y, -1f, 1f) : 0f; // rows go down, like the stage
        return new Vector2((u + 1f) * 0.5f * (cols - 1), (v + 1f) * 0.5f * (rws - 1));
    }

    void ApplyPoses(int cols, int rws, Vector2 f, Vector2 f0)
    {
        if (targets == null || targets.Length == 0 || parts == null) return;
        if (data == null || !ReferenceEquals(parsedPoses, poses)) { data = Parse(poses); parsedPoses = poses; }
        int n = targets.Length;
        if (data.Length < cols * rws * n * 5) return;
        for (int i = 0; i < n && i < parts.Length; i++)
        {
            Transform t = targets[i];
            if (t == null) continue;
            int pt = parts[i];
            bool snap = (pt & 16) != 0; // snaps: the nearest spot
            float x, y, r, sx, sy, cx, cy, cr, csx, csy;
            Sample(cols, rws, snap ? Mathf.Round(f.x) : f.x, snap ? Mathf.Round(f.y) : f.y, i, out x, out y, out r, out sx, out sy);
            Sample(cols, rws, snap ? Mathf.Round(f0.x) : f0.x, snap ? Mathf.Round(f0.y) : f0.y, i, out cx, out cy, out cr, out csx, out csy);
            float kx = Mathf.Abs(csx) > 1e-5f ? sx / csx : 1f, ky = Mathf.Abs(csy) > 1e-5f ? sy / csy : 1f;
            Change ch;
            ch.pos = (pt & 1) != 0 ? new Vector3(x - cx, y - cy, 0f) * weight : Vector3.zero;
            ch.rot = (pt & 2) != 0 ? Mathf.DeltaAngle(cr, r) * weight : 0f;
            ch.scale = (pt & 4) != 0 ? new Vector2(Mathf.Lerp(1f, kx, weight), Mathf.Lerp(1f, ky, weight)) : Vector2.one;
            Shared s;
            if (!shared.TryGetValue(t, out s)) shared[t] = s = new Shared();
            Vector3 cp = t.localPosition, cs = t.localScale;
            float cz = t.localEulerAngles.z;
            if (!s.has || cp != s.wrotePos) s.basePos = cp; // the Animator (or something else) set it since: that is the new base
            if (!s.has || Mathf.Abs(Mathf.DeltaAngle(cz, s.wroteRot)) > 0.001f) s.baseRot = cz;
            if (!s.has || cs != s.wroteScale) s.baseScale = cs;
            s.has = true; s.d[this] = ch;
            Vector3 P = s.basePos, S = s.baseScale;
            float R = s.baseRot;
            foreach (var e in s.d.Values) { P += e.pos; R += e.rot; S = new Vector3(S.x * e.scale.x, S.y * e.scale.y, S.z); }
            if (P != cp) t.localPosition = P;
            if (Mathf.Abs(Mathf.DeltaAngle(R, cz)) > 0.0001f) t.localRotation = Quaternion.Euler(0f, 0f, R);
            if (S != cs) t.localScale = S;
            s.wrotePos = t.localPosition; s.wroteRot = t.localEulerAngles.z; s.wroteScale = t.localScale;
        }
    }

    /// <summary>The values of target i blended from the four spots around (fx, fy).</summary>
    void Sample(int cols, int rws, float fx, float fy, int i, out float x, out float y, out float r, out float sx, out float sy)
    {
        int c0 = Mathf.Min(Mathf.FloorToInt(fx), Mathf.Max(cols - 2, 0)), c1 = Mathf.Min(c0 + 1, cols - 1);
        int r0 = Mathf.Min(Mathf.FloorToInt(fy), Mathf.Max(rws - 2, 0)), r1 = Mathf.Min(r0 + 1, rws - 1);
        float kx = fx - c0, ky = fy - r0;
        int s00 = r0 * cols + c0, s01 = r0 * cols + c1, s10 = r1 * cols + c0, s11 = r1 * cols + c1;
        float w00 = (1f - kx) * (1f - ky), w01 = kx * (1f - ky), w10 = (1f - kx) * ky, w11 = kx * ky;
        float a0 = Val(s00, i, 2);
        x = w00 * Val(s00, i, 0) + w01 * Val(s01, i, 0) + w10 * Val(s10, i, 0) + w11 * Val(s11, i, 0);
        y = w00 * Val(s00, i, 1) + w01 * Val(s01, i, 1) + w10 * Val(s10, i, 1) + w11 * Val(s11, i, 1);
        r = a0 + w01 * Mathf.DeltaAngle(a0, Val(s01, i, 2)) + w10 * Mathf.DeltaAngle(a0, Val(s10, i, 2)) + w11 * Mathf.DeltaAngle(a0, Val(s11, i, 2));
        sx = w00 * Val(s00, i, 3) + w01 * Val(s01, i, 3) + w10 * Val(s10, i, 3) + w11 * Val(s11, i, 3);
        sy = w00 * Val(s00, i, 4) + w01 * Val(s01, i, 4) + w10 * Val(s10, i, 4) + w11 * Val(s11, i, 4);
    }

    float Val(int s, int i, int k) { return data[(s * targets.Length + i) * 5 + k]; }

    /// <summary>Switches: what the animation shows, or the nearest spot's look when the controller is away from where the animation puts it.</summary>
    void ApplyLooks(int cols, int rws, Vector2 f, Vector2 f0)
    {
        if (renderers == null || renderers.Length == 0) return;
        if (lookData == null || !ReferenceEquals(parsedLooks, looks)) { lookData = Parse(looks); parsedLooks = looks; }
        int m = renderers.Length;
        if (lookData.Length < cols * rws * m * 3) return;
        int s = Mathf.Clamp(Mathf.RoundToInt(f.y), 0, rws - 1) * cols + Mathf.Clamp(Mathf.RoundToInt(f.x), 0, cols - 1); // switches take the nearest spot
        int s0 = Mathf.Clamp(Mathf.RoundToInt(f0.y), 0, rws - 1) * cols + Mathf.Clamp(Mathf.RoundToInt(f0.x), 0, cols - 1);
        bool away = s != s0 && weight > 0f;
        for (int j = 0; j < m; j++)
        {
            SpriteRenderer sr = renderers[j];
            if (sr == null) continue;
            LookShared L;
            if (!lookShared.TryGetValue(sr, out L)) lookShared[sr] = L = new LookShared();
            int b = (s * m + j) * 3, si = (int)lookData[b];
            float a = lookData[b + 1], on = lookData[b + 2];
            if (sprites != null && ((si >= 0 && si < sprites.Length) || L.hasS))
            {
                if (!L.hasS || sr.sprite != L.wroteS) L.baseS = sr.sprite;
                Sprite want = away && si >= 0 && si < sprites.Length ? sprites[si] : L.baseS;
                if (sr.sprite != want) sr.sprite = want;
                L.wroteS = sr.sprite; L.hasS = true;
            }
            if (a >= 0f || L.hasA)
            {
                Color c = sr.color;
                if (!L.hasA || Mathf.Abs(c.a - L.wroteA) > 0.0001f) L.baseA = c.a;
                float want = away && a >= 0f ? Mathf.Lerp(L.baseA, a, weight) : L.baseA;
                if (Mathf.Abs(c.a - want) > 0.0001f) { c.a = want; sr.color = c; }
                L.wroteA = sr.color.a; L.hasA = true;
            }
            if (on >= 0f || L.hasOn)
            {
                bool cur = sr.gameObject.activeSelf;
                if (!L.hasOn || cur != L.wroteOn) L.baseOn = cur;
                bool want = away && on >= 0f ? on > 0.5f : L.baseOn;
                if (cur != want) sr.gameObject.SetActive(want);
                L.wroteOn = want; L.hasOn = true;
            }
        }
    }

    static float[] Parse(string text)
    {
        string[] bits = (text ?? "").Split((char[])null, System.StringSplitOptions.RemoveEmptyEntries); // split on any white space
        float[] d = new float[bits.Length];
        for (int i = 0; i < bits.Length; i++) float.TryParse(bits[i], NumberStyles.Float, CultureInfo.InvariantCulture, out d[i]);
        return d;
    }

    [Header("How it is drawn in the Scene view")]
    [Tooltip("0 its box or line, 1 a circle, 2 just the knob (it moves freely).")]
    public int look = 0;
    public Color color = new Color(1f, 0.55f, 0.1f, 0.95f);
    public string label = "";

    // Its box (or line, or circle) and its knob, in the Scene view (Gizmos on), selected or not, so you can find it and drag it
    void OnDrawGizmos()
    {
        Gizmos.matrix = transform.parent != null ? transform.parent.localToWorldMatrix : Matrix4x4.identity;
        Gizmos.color = color;
        float k = Mathf.Max(0.06f, Mathf.Max(halfSize.x, halfSize.y) * 0.07f);
        if (look == 1) { const int N = 48; for (int i = 0; i < N; i++) { float a = i * Mathf.PI * 2f / N, b = (i + 1) * Mathf.PI * 2f / N; Gizmos.DrawLine(rest + new Vector3(Mathf.Cos(a) * halfSize.x, Mathf.Sin(a) * halfSize.y, 0f), rest + new Vector3(Mathf.Cos(b) * halfSize.x, Mathf.Sin(b) * halfSize.y, 0f)); } }
        else if (look != 2)
        {
            float w = columns > 1 ? halfSize.x : 0f, h = rows > 1 ? halfSize.y : 0f;
            if (w > 0f && h > 0f) Gizmos.DrawWireCube(rest, new Vector3(w * 2f, h * 2f, 0f));
            else if (w > 0f) { Gizmos.DrawLine(rest - new Vector3(w, 0f, 0f), rest + new Vector3(w, 0f, 0f)); Gizmos.DrawLine(rest + new Vector3(-w, -k, 0f), rest + new Vector3(-w, k, 0f)); Gizmos.DrawLine(rest + new Vector3(w, -k, 0f), rest + new Vector3(w, k, 0f)); } // left–right
            else if (h > 0f) { Gizmos.DrawLine(rest - new Vector3(0f, h, 0f), rest + new Vector3(0f, h, 0f)); Gizmos.DrawLine(rest + new Vector3(-k, -h, 0f), rest + new Vector3(k, -h, 0f)); Gizmos.DrawLine(rest + new Vector3(-k, h, 0f), rest + new Vector3(k, h, 0f)); } // up–down
        }
        Gizmos.DrawSphere(transform.localPosition, k);
        Gizmos.color = Color.white; Gizmos.DrawWireSphere(transform.localPosition, k * 1.3f);
#if UNITY_EDITOR
        if (!string.IsNullOrEmpty(label)) { Gizmos.matrix = Matrix4x4.identity; Vector3 at = (transform.parent != null ? transform.parent.TransformPoint(rest + new Vector3(-halfSize.x, halfSize.y, 0f)) : rest + new Vector3(-halfSize.x, halfSize.y, 0f)); UnityEditor.Handles.color = color; UnityEditor.Handles.Label(at, label); }
#endif
    }
}
`;
  /** Change color, Black & white and Rainbow on a sprite: the same math as the editor (canvas "color" blend, CSS filters). */
  const FX_SHADER = `// Toonzi 2D: Change color, Black & white and Rainbow, worked out on the sprite. ToonziSpriteFX sets the values
// (the animations key them there), so the layer keeps its bones, controllers and keyframes.
Shader "Toonzi/Sprite FX"
{
    Properties
    {
        [PerRendererData] _MainTex ("Sprite Texture", 2D) = "white" {}
        _Color ("Tint", Color) = (1,1,1,1)
        [PerRendererData] _TintColor ("Change color", Color) = (1,1,1,1)
        [PerRendererData] _TintAmount ("Change color amount", Range(0,1)) = 0
        [PerRendererData] _TintMode ("Change color mode (0 replace, 1 tint, 2 multiply)", Float) = 0
        [PerRendererData] _Gray ("Black and white", Range(0,1)) = 0
        [PerRendererData] _Hue ("Hue (degrees)", Float) = 0
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "IgnoreProjector"="True" "RenderType"="Transparent" "PreviewType"="Plane" "CanUseSpriteAtlas"="True" }
        Cull Off
        Lighting Off
        ZWrite Off
        Blend One OneMinusSrcAlpha
        Pass
        {
        CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            struct appdata_t { float4 vertex : POSITION; float4 color : COLOR; float2 texcoord : TEXCOORD0; };
            struct v2f { float4 vertex : SV_POSITION; fixed4 color : COLOR; float2 texcoord : TEXCOORD0; };
            sampler2D _MainTex;
            fixed4 _Color;
            float4 _TintColor;
            float _TintAmount, _TintMode, _Gray, _Hue;
            v2f vert(appdata_t v) { v2f o; o.vertex = UnityObjectToClipPos(v.vertex); o.texcoord = v.texcoord; o.color = v.color * _Color; return o; }
            float lum(float3 c) { return dot(c, float3(0.3, 0.59, 0.11)); }
            float3 setLum(float3 c, float l)
            {
                c += l - lum(c);
                float L = lum(c), n = min(min(c.r, c.g), c.b), x = max(max(c.r, c.g), c.b);
                if (n < 0) c = L + (c - L) * L / (L - n);
                if (x > 1) c = L + (c - L) * (1 - L) / (x - L);
                return c;
            }
            fixed4 frag(v2f i) : SV_Target
            {
                fixed4 px = tex2D(_MainTex, i.texcoord);
                float3 c = px.rgb;
                if (_TintAmount > 0)
                {
                    float3 t = _TintColor.rgb;
                    if (_TintMode > 0.5 && _TintMode < 1.5) t = setLum(_TintColor.rgb, lum(c));
                    else if (_TintMode >= 1.5) t = c * _TintColor.rgb;
                    c = lerp(c, t, saturate(_TintAmount));
                }
                if (_Gray > 0) c = lerp(c, dot(c, float3(0.2126, 0.7152, 0.0722)).xxx, saturate(_Gray));
                if (_Hue != 0)
                {
                    float a = radians(_Hue), cs = cos(a), sn = sin(a);
                    float3x3 m = float3x3(0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928,
                                          0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.140, 0.072 - cs * 0.072 - sn * 0.283,
                                          0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072);
                    c = saturate(mul(m, c));
                }
                fixed4 o = fixed4(c, px.a) * i.color;
                o.rgb *= o.a;
                return o;
            }
        ENDCG
        }
    }
}
`;
  const FX_CS = `// Toonzi 2D: Change color, Black & white and Rainbow on this sprite (shader Toonzi/Sprite FX). The animations key
// these values; they go to the SpriteRenderer through a property block, so its material stays shared.
using UnityEngine;

[ExecuteAlways]
[DisallowMultipleComponent]
[RequireComponent(typeof(SpriteRenderer))]
public class ToonziSpriteFX : MonoBehaviour
{
    [Tooltip("Change color: the color")] public Color tintColor = Color.white;
    [Tooltip("Change color: how much (0 off)")] [Range(0f, 1f)] public float tintAmount = 0f;
    [Tooltip("Change color: 0 replaces the color, 1 tints (keeps light and shade), 2 multiplies")] public float tintMode = 0f;
    [Tooltip("Black and white (0 off, 1 all gray)")] [Range(0f, 1f)] public float gray = 0f;
    [Tooltip("Rainbow: the hue turned by this many degrees")] public float hue = 0f;

    SpriteRenderer sr;
    MaterialPropertyBlock block;
    static readonly int TintColorId = Shader.PropertyToID("_TintColor"), TintAmountId = Shader.PropertyToID("_TintAmount"), TintModeId = Shader.PropertyToID("_TintMode"), GrayId = Shader.PropertyToID("_Gray"), HueId = Shader.PropertyToID("_Hue");

    void OnEnable() { Apply(); }
    void OnValidate() { Apply(); }
    void OnDidApplyAnimationProperties() { Apply(); }
    void LateUpdate() { Apply(); }

    public void Apply()
    {
        if (sr == null) sr = GetComponent<SpriteRenderer>();
        if (sr == null) return;
        if (block == null) block = new MaterialPropertyBlock();
        sr.GetPropertyBlock(block);
        block.SetColor(TintColorId, tintColor);
        block.SetFloat(TintAmountId, tintAmount);
        block.SetFloat(TintModeId, tintMode);
        block.SetFloat(GrayId, gray);
        block.SetFloat(HueId, hue);
        sr.SetPropertyBlock(block);
    }
}
`;
  const FX_MAT = (shaderGuid) => `${HEAD}--- !u!21 &2100000\nMaterial:\n  serializedVersion: 8\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_Name: Toonzi Sprite FX\n  m_Shader: {fileID: 4800000, guid: ${shaderGuid}, type: 3}\n  m_Parent: {fileID: 0}\n  m_ModifiedSerializedProperties: 0\n  m_ValidKeywords: []\n  m_InvalidKeywords: []\n  m_LightmapFlags: 4\n  m_EnableInstancingVariants: 0\n  m_DoubleSidedGI: 0\n  m_CustomRenderQueue: -1\n  stringTagMap: {}\n  disabledShaderPasses: []\n  m_LockedProperties: \n  m_SavedProperties:\n    serializedVersion: 3\n    m_TexEnvs:\n    - _MainTex:\n        m_Texture: {fileID: 0}\n        m_Scale: {x: 1, y: 1}\n        m_Offset: {x: 0, y: 0}\n    m_Ints: []\n    m_Floats:\n    - _Gray: 0\n    - _Hue: 0\n    - _TintAmount: 0\n    - _TintMode: 0\n    m_Colors:\n    - _Color: {r: 1, g: 1, b: 1, a: 1}\n    - _TintColor: {r: 1, g: 1, b: 1, a: 1}\n  m_BuildTextureStacks: []\n`;
  const RIG_ASMDEF = JSON.stringify({ name: 'StoryboardStudio.Editor', rootNamespace: '', references: ['Unity.2D.Sprite.Editor'], includePlatforms: ['Editor'], excludePlatforms: [], allowUnsafeCode: false, overrideReferences: false, precompiledReferences: [], autoReferenced: false, defineConstraints: ['STORYBOARD_SPRITE_API'], versionDefines: [{ name: 'com.unity.2d.sprite', expression: '1.0.0', define: 'STORYBOARD_SPRITE_API' }], noEngineReferences: false }, null, 4);
  const SPRITE_SKIN_GUID = '57c008f954fe54a8bb972de1018a2cb8'; // UnityEngine.U2D.Animation.SpriteSkin (2D Animation)

  // ================= build
  async function build(screens, opt) {
    const G = await E.collect(screens, Object.assign({}, opt, { shaderFx: opt.shaderFx !== false, warpBones: true })), fps = G.fps, base = opt.base || 'animation', title = fileName(opt.title || base), warnings = new Set(G.warnings);
    if (opt.prog) opt.prog(0.75, 'Building the Unity package…');
    const W0 = G.w, H0 = G.h, UNIT = 100; // 100 px = 1 unit
    const sub = String(opt.folder || '').split('/').filter(Boolean).map(fileName).join('/'); // opt.folder: a sub folder of Assets (Art/Characters); Unity makes missing parents itself
    const root = opt.root || 'Assets/' + (sub ? sub + '/' : '') + title, assets = []; // { path, data (Uint8Array|string), meta } (opt.root: a group's folder, see buildGroups)
    const asset = async (path, data, metaFn) => { const g = await guidOf(base + '|' + path); assets.push({ path, data, meta: metaFn(g), guid: g }); return g; };
    const folder = async path => asset(path, null, META.folder);
    // shared helper scripts live in one place (Assets/StoryboardStudio) with fixed GUIDs, so importing several exports never duplicates them
    const shared = async (path, data, metaFn) => { const g = await guidOf('sb-shared|' + path); if (!assets.some(a => a.path === path)) assets.push({ path, data, meta: metaFn(g), guid: g }); return g; };
    const SHARED = 'Assets/StoryboardStudio';
    await folder(root); const spritesFolder = await folder(root + '/Sprites'); await folder(root + '/Animations');
    // a Sprite Atlas holding the Sprites folder: Unity packs every picture into shared textures (fewer draw calls), in builds and play mode
    await asset(`${root}/${fileName(title)} Atlas.spriteatlas`, `${HEAD}--- !u!687078895 &4343727234628468602\nSpriteAtlas:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_Name: ${ystr(fileName(title) + ' Atlas')}\n  m_EditorData:\n    serializedVersion: 2\n    textureSettings:\n      serializedVersion: 2\n      anisoLevel: 0\n      compressionQuality: 50\n      maxTextureSize: 4096\n      textureCompression: 0\n      filterMode: 1\n      generateMipMaps: 0\n      readable: 0\n      crunchedCompression: 0\n      sRGB: 1\n    platformSettings: []\n    packingSettings:\n      serializedVersion: 2\n      padding: 4\n      blockOffset: 1\n      allowAlphaSplitting: 0\n      enableRotation: 0\n      enableTightPacking: 0\n      enableAlphaDilation: 0\n    secondaryTextureSettings: {}\n    variantMultiplier: 1\n    packables:\n    - {fileID: 102900000, guid: ${spritesFolder}, type: 3}\n    bindAsDefault: 1\n    isAtlasV2: 0\n    cachedData: {fileID: 0}\n  m_MasterAtlas: {fileID: 0}\n  m_PackedSprites: []\n  m_PackedSpriteNamesToIndex: []\n  m_RenderDataMap: {}\n  m_Tag: ${ystr(fileName(title) + ' Atlas')}\n  m_IsVariant: 0\n`, gg => META.native(gg, '4343727234628468602'));

    // ---------- conversion: stage pixels (y down) → Unity units (y up), the screen's middle at 0
    const L = m => new DOMMatrix([m.a, -m.b, -m.c, m.d, m.e / UNIT, -m.f / UNIT]); // L·m·L⁻¹ for a local matrix
    const ROOTW = new DOMMatrix().translateSelf(W0 / 2, H0 / 2); // what the prefab root is, in stage pixels
    const trs = (W, P) => B.decompose(L(E.local(W, P || ROOTW)));

    // ---------- the GameObject tree
    const objs = []; // { key, name, parent, kids, nd, world(c,i), fid: { go, tr, ... } }
    const byKey = new Map(), rootObj = { name: goName(title), kids: [], comps: [], path: '', world: () => ROOTW };
    const mk = (parent, name, extra) => { const used = parent.used || (parent.used = new Set()); let nm = goName(name), i = 2; while (used.has(nm)) nm = `${goName(name)} ${i++}`; used.add(nm); const o = Object.assign({ name: nm, parent, kids: [], comps: [] }, extra); o.path = parent === rootObj ? nm : `${parent.path}/${nm}`; parent.kids.push(o); objs.push(o); return o; };
    const kids = new Map(); for (const nd of G.nodes) { const p = nd.parent && G.byKey.has(nd.parent) ? nd.parent : null; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(nd); }
    const trackW = key => (c, i) => { const t = c.tracks.get(key); return t && t.W[i]; };
    // bones first, so riding layers can hang on them
    const joints = G.nodes.filter(j => j.kind === 'joint');
    function place(nd, parent) {
      if (nd.kind === 'joint') return;
      if (nd.kind === 'rig') {
        const r = mk(parent, nd.name, { nd, world: trackW(nd.key) }); byKey.set(nd.key, r);
        const addJ = (j, par) => { const o = mk(par, j.name, { nd: j, world: trackW(j.key), bone: true }); byKey.set(j.key, o); joints.filter(x => x.parent === j.key).forEach(x => addJ(x, o)); };
        joints.filter(j => j.parent === nd.key).forEach(j => addJ(j, r)); return;
      }
      if (nd.kind === 'ctrl') { byKey.set(nd.key, mk(parent, nd.name, { nd, world: trackW(nd.key) })); return; }
      if (nd.kind === 'particles') { byKey.set(nd.key, mk(parent, nd.name, { nd, world: trackW(nd.key), ptc: true })); return; }
      if (nd.kind === 'group') { const g = mk(parent, nd.name, { nd, world: trackW(nd.key) }); byKey.set(nd.key, g); (kids.get(nd.key) || []).forEach(c => place(c, g)); return; }
      if (nd.kind === 'layer' && nd.pics.length) byKey.set(nd.key, mk(parent, nd.name, { nd, world: nd.skin ? (c, i) => trackW(nd.key)(c, i) && nd.skin.M0 : trackW(nd.key), layer: true }));
    }
    // rigs and controllers before layers (so a layer riding on a bone finds it)
    const top = kids.get(null) || [];
    const placeAll = (list, parent) => list.forEach(nd => place(nd, parent));
    placeAll(top, rootObj);
    // riding layers move under their bone
    for (const o of objs.slice()) if (o.layer && o.nd.follow && byKey.has(o.nd.follow) && !o.nd.skin) {
      const bone = byKey.get(o.nd.follow); o.parent.kids.splice(o.parent.kids.indexOf(o), 1); o.parent.used.delete(o.name);
      const used = bone.used || (bone.used = new Set()); let nm = o.name, i = 2; while (used.has(nm)) nm = `${o.name} ${i++}`; used.add(nm); o.name = nm; o.parent = bone; bone.kids.push(o);
    }
    const fixPaths = o => { for (const k of o.kids) { k.path = o === rootObj ? k.name : `${o.path}/${k.name}`; fixPaths(k); } }; fixPaths(rootObj);
    const firstWorld = o => { for (const c of G.clips) for (let i = 0; i < c.n; i++) { const W = o.world(c, i); if (W) return W; } return null; };
    const worldOf = (o, c, i) => o === rootObj ? ROOTW : o.world(c, i) || firstWorld(o) || worldOf(o.parent, c, i);
    const localAt = (o, c, i) => { const W = o.world(c, i); return W ? trs(W, worldOf(o.parent, c, i)) : null; };

    // ---------- sprites (one per layer frame)
    const sortOrder = new Map(); [...G.order].reverse().forEach((k, i) => sortOrder.set(k, i * 2)); // back = 0
    const spriteRef = new Map(), usedFiles = new Set(); // `${key}:${f}` → guid
    const uniqueFile = (dir, nm, extn) => { let p = `${dir}/${nm}${extn}`, i = 2; while (usedFiles.has(p.toLowerCase())) p = `${dir}/${nm} ${i++}${extn}`; usedFiles.add(p.toLowerCase()); return p; };
    let pixFolder = null;
    for (const o of objs) if (o.layer) {
      const nd = o.nd, pics = nd.skin ? [nd.skin.pic] : nd.pics;
      for (const pic of pics) {
        if (nd.pixel && !pixFolder) pixFolder = await folder(root + '/Pixel Sprites'); // outside the atlas (it smooths), drawn with Point filter
        const k = pic.k, h = pic.h, ppu = UNIT * k, file = uniqueFile(nd.pixel ? `${root}/Pixel Sprites` : `${root}/Sprites`, `${fileName(o.name)}${pics.length > 1 ? ' ' + SB.engines.picName(pic) : ''}`, '.png');
        const meta = { point: !!nd.pixel, px: -pic.x0 / pic.w, py: (pic.y0 + pic.h) / pic.h, ppu, spriteId: (await guidOf('sprite|' + base + '|' + file)) };
        if (nd.skin) meta.rig = rigData(nd.skin, pic, o);
        const g = await asset(file, G.png(pic), gg => META.sprite(gg, meta)); spriteRef.set(`${nd.key}:${pic.f}`, g); void h;
      }
    }
    function rigData(s, pic, o) {
      const k = pic.k, Sx = x => (x - pic.x0) * k, Sy = y => (pic.y0 + pic.h - y) * k, M0i = s.M0.inverse();
      // sprite bones in hierarchy order (parents first)
      const depth = key => { let d = 0, j = G.byKey.get(key); while (j && j.kind === 'joint') { d++; j = G.byKey.get(j.parent); } return d; };
      const orderJ = s.joints.map((key, i) => ({ key, i })).sort((a, b) => depth(a.key) - depth(b.key)), remap = new Map(orderJ.map((x, ni) => [x.i, ni]));
      const frames = orderJ.map(({ key, i }) => { const m = M0i.multiply(s.binds[i]); return { key, x: Sx(m.e), y: Sy(m.f), ang: Math.atan2(-m.b, m.a) * 180 / Math.PI }; });
      const bones = frames.map((fr, bi) => {
        let pk = G.byKey.get(fr.key).parent, pi = -1; while (pk && G.byKey.get(pk) && G.byKey.get(pk).kind === 'joint') { const at = frames.findIndex(x => x.key === pk); if (at >= 0) { pi = at; break; } pk = G.byKey.get(pk).parent; }
        const j = G.byKey.get(fr.key), len = Math.max(1, (j.len || 10) * k);
        if (pi < 0) return { name: j.name, guid: '', x: fr.x, y: fr.y, angle: fr.ang, length: len, parent: -1 };
        const p = frames[pi], a = -p.ang * Math.PI / 180, dx = fr.x - p.x, dy = fr.y - p.y;
        return { name: j.name, guid: '', x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a), angle: fr.ang - p.ang, length: len, parent: pi };
      });
      bones.forEach((b, i) => { b.guid = hex(te.encode((o.name + '/' + b.name + '/' + i).padEnd(16, '#'))).slice(0, 32); b.x = Math.round(b.x * 1000) / 1000; b.y = Math.round(b.y * 1000) / 1000; b.angle = Math.round(b.angle * 1000) / 1000; b.length = Math.round(b.length * 1000) / 1000; });
      const verts = [], boneIndex = [], boneWeight = [];
      s.verts.forEach(([x, y], vi) => { verts.push(Math.round(Sx(x) * 100) / 100, Math.round(Sy(y) * 100) / 100); const w = s.weights[vi].map(([j, x2]) => [remap.get(j), x2]).sort((a, b) => b[1] - a[1]); for (let q = 0; q < 4; q++) { boneIndex.push(w[q] ? w[q][0] : 0); boneWeight.push(w[q] ? Math.round(w[q][1] * 10000) / 10000 : 0); } });
      o.skinBones = orderJ.map(x => x.key);
      return { bones, verts, tris: s.tris, edges: s.edges.flat(), boneIndex, boneWeight };
    }

    // ---------- file ids
    if (G.physics && G.physics.keys.size && G.physics.edges !== 'none') mk(rootObj, 'Screen edges', { world: () => ROOTW, edges: G.physics.edges });
    for (const o of [rootObj, ...objs]) { const id = o === rootObj ? 'root' : (o.nd ? o.nd.key : o.path); o.go = await fileIdOf(base + '|go|' + id + '|' + o.path); o.tr = await fileIdOf(base + '|tr|' + id + '|' + o.path); }

    // ---------- clips: which values move in any screen (those get keys in every clip)
    /** A layer's shader values per frame (track.fx from js/io/engines.js), gaps filled: { ta, tc: [r, g, b], tm, gray, hue (unwrapped) }. */
    const fxSeries = (tr, cn) => { const out = []; let last = { ta: 0, tc: [1, 1, 1], tm: 0, gray: 0, hue: 0 };
      for (let i = 0; i < cn; i++) { const v = tr && tr.fx && tr.fx[i]; if (v) last = { ta: v.ta, tc: v.tc ? B.rgba(v.tc).slice(0, 3) : last.tc, tm: v.tm ?? last.tm, gray: v.gray, hue: v.hue }; out.push(last); }
      const h = B.unwrap(out.map(v => v.hue)); return out.map((v, i) => Object.assign({}, v, { hue: h[i] })); };
    // ToonziSpriteFX fields: [field, value of a frame, steps (switches)]
    const FXF = [['tintAmount', v => v.ta], ['tintColor.r', v => v.tc[0]], ['tintColor.g', v => v.tc[1]], ['tintColor.b', v => v.tc[2]], ['tintMode', v => v.tm, true], ['gray', v => v.gray], ['hue', v => v.hue]];
    const props = new Map(), series = [];
    G.clips.forEach((c, ci) => {
      const m = new Map(); series.push(m);
      for (const o of objs) {
        const tr = o.nd && c.tracks.get(o.nd.key), Ls = [], vis = [], a = [], fi = [], em = [];
        for (let i = 0; i < c.n; i++) { Ls.push(o.nd && o.nd.skin ? null : localAt(o, c, i)); vis.push(!!(tr && tr.on[i])); a.push(tr ? U.clamp(tr.a[i] || 0, 0, 1) : 0); fi.push(tr ? tr.fi[i] || 0 : 0); em.push(!(tr && tr.em && tr.em[i] === false)); }
        m.set(o, { L: E.steady(E.filled(Ls)), vis, a, fi, em, here: !!tr, fx: o.layer && o.nd.fx && !o.nd.mask ? fxSeries(tr, c.n) : null }); // a flip stays a flip (negative scale), never a half turn
      }
    });
    // what moves in the animations (controller pose grids don't count: they live in their StoryboardController, and the
    // controllers themselves must stay free to move while an animation plays)
    const anim = series.filter((s, ci) => !G.clips[ci].pose);
    const L0 = new Map(objs.map(o => { for (const s of anim) { const l = s.get(o).L.find(Boolean); if (l) return [o, l]; } return [o, o.nd && o.nd.skin ? trs(o.nd.skin.M0, worldOf(o.parent, G.clips[0], 0)) : { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }]; }));
    for (const o of objs) {
      const P = new Set(), l0 = L0.get(o); props.set(o, P);
      for (const s of anim) {
        const v = s.get(o), Lf = v.L.map(l => l || l0);
        if (Lf.some(l => Math.abs(l.x - l0.x) > 1e-4 || Math.abs(l.y - l0.y) > 1e-4)) P.add('pos'); if (Lf.some(l => Math.abs(l.rot - l0.rot) > 0.01)) P.add('rot'); if (Lf.some(l => Math.abs(l.sx - l0.sx) > 1e-4 || Math.abs(l.sy - l0.sy) > 1e-4)) P.add('scale');
        if (o.ptc && v.vis.some(x => !x)) P.add('active'); // a particles object turns on and off
        if (o.ptc && anim.some(s2 => s2.get(o).em.some(x => x !== v.em[0]))) P.add('emit'); // and starts and stops sending out particles (Emitting, keyed)
        if (v.fx) for (const [k, get] of FXF) if (v.fx.some(x => Math.abs(get(x) - get(v.fx[0])) > 1e-4)) P.add('fx:' + k); // shader values that change
        if (o.layer) { if (v.vis.some(x => !x)) P.add('active'); if (v.a.some((x, i) => v.vis[i] && Math.abs(x - 1) > 0.004)) P.add('alpha'); if (!o.nd.skin && o.nd.pics.length > 1 && (new Set(v.fi.filter((f, i) => v.vis[i])).size > 1 || (G.clips[series.indexOf(s)].tracks.get(o.nd.key) || {}).fev)) P.add('sprite'); }
      }
    }
    for (const o of objs) if (o.nd && o.nd.body && o.nd.body.mode === 'body') { const P = props.get(o); P.delete('pos'); P.delete('rot'); } // the engine moves its bodies
    // ---------- controllers that drive something: their grid of poses becomes a table on a StoryboardController
    const poseClips = G.clips.map((c, ci) => c.pose ? ci : -1).filter(ci => ci >= 0);
    const ctrlScript = objs.some(o => o.nd && o.nd.kind === 'ctrl') ? await guidOf('sb-shared|' + SHARED + '/StoryboardController.cs') : null; // every controller gets it (so it shows in the Scene view)
    const ctrlLook = o => { const c = o.nd.o, mo = c.ctype === 'custom' && c.lock ? c.lock : c.ctype || 'xy', col = B.rgba(c.color || '#FF8A1F'); return `  look: ${mo === 'free' ? 2 : c.ctype === 'custom' && c.cshape === 'circle' && mo !== 'x' && mo !== 'y' ? 1 : 0}\n  color: {r: ${n(col[0])}, g: ${n(col[1])}, b: ${n(col[2])}, a: 0.95}\n  label: ${ystr(c.label || c.name)}\n`; };
    /** A controller's rest (the middle of its box) and half box size, in its parent's space (units): from where the pose grid put it. */
    const ctrlRest = (o, c) => { const P = c.pose, PW = worldOf(o.parent, c, P.ri), at = W => W && trs(W, PW), r = at(P.restW), rt = at(P.rightW), dn = at(P.downW), l = L0.get(o) || { x: 0, y: 0 };
      return r ? { x: r.x, y: r.y, hx: rt ? Math.abs(rt.x - r.x) : P.rw / UNIT, hy: dn ? Math.abs(dn.y - r.y) : P.rh / UNIT } : { x: l.x, y: l.y, hx: P.rw / UNIT, hy: P.rh / UNIT }; };
    /** Where the animations put it at the start (they key animAt with it): the script only changes things when it is moved away. */
    const animAtOf = o => { const l = L0.get(o) || { x: 0, y: 0 }; return `  animAt: {x: ${n(l.x)}, y: ${n(l.y)}, z: 0}\n`; };
    // ---------- prefab
    const doc = []; const D = (cls, id, body) => doc.push(`--- !u!${cls} &${id}\n${body}`);
    const comp = (o, cls, id) => o.comps.push({ cls, id });
    const masksByGroup = new Map(); for (const o of objs) if (o.layer && o.nd.mask) masksByGroup.set(o.nd.parent, o);
    const leavesUnder = key => { const out = []; (function w(k) { for (const nd of G.nodes) if (nd.parent === k) { if (nd.kind === 'layer') out.push(nd.key); else if (nd.kind === 'group') w(nd.key); } })(key); return out; };
    const maskInteraction = new Map();
    for (const [gk, mo] of masksByGroup) for (const lk of leavesUnder(gk)) if (lk !== mo.nd.key) maskInteraction.set(lk, { mode: mo.nd.mask.mode === 'out' ? 2 : 1, mask: mo });
    const controllerGuid = await guidOf(base + '|' + `${root}/${title}.controller`);
    // effects done by a shader (Change color, Black & white, Rainbow): one shared material, a ToonziSpriteFX on each such layer
    const fxObjs = objs.filter(o => o.layer && o.nd.fx && !o.nd.mask); let fxScript = null, fxMat = null;
    if (fxObjs.length) { await shared(SHARED, null, META.folder); const sg = await shared(SHARED + '/ToonziSpriteFX.shader', FX_SHADER, gg => META.plain(gg, 'ShaderImporter'));
      fxMat = await shared(SHARED + '/Toonzi Sprite FX.mat', FX_MAT(sg), gg => META.native(gg, 2100000)); fxScript = await shared(SHARED + '/ToonziSpriteFX.cs', FX_CS, META.script); }
    const rendererBase = (o, fid, order, mats) => `  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: ${ref(o.go)}\n  m_Enabled: 1\n  m_CastShadows: 0\n  m_ReceiveShadows: 0\n  m_DynamicOccludee: 1\n  m_MotionVectors: 1\n  m_LightProbeUsage: 1\n  m_ReflectionProbeUsage: 1\n  m_RenderingLayerMask: 1\n  m_RendererPriority: 0\n  m_Materials:\n  - ${typeof mats === 'string' ? mats : `{fileID: ${mats}, guid: 0000000000000000f000000000000000, type: 0}`}\n  m_StaticBatchInfo:\n    firstSubMesh: 0\n    subMeshCount: 0\n  m_StaticBatchRoot: {fileID: 0}\n  m_ProbeAnchor: {fileID: 0}\n  m_LightProbeVolumeOverride: {fileID: 0}\n  m_SortingLayerID: 0\n  m_SortingLayer: 0\n  m_SortingOrder: ${order}\n`;
    for (const o of objs) {
      if (!o.layer) continue; const nd = o.nd, first = series[0].get(o), f0 = nd.skin ? nd.skin.pic.f : (first.here ? first.fi.find((f, i) => first.vis[i]) ?? nd.pics[0].f : nd.pics[0].f);
      const sg = spriteRef.get(`${nd.key}:${f0}`) || spriteRef.get(`${nd.key}:${nd.pics[0].f}`), pic = (nd.skin ? nd.skin.pic : nd.pics.find(p => p.f === f0)) || nd.pics[0], order = sortOrder.get(nd.key) || 0;
      if (nd.mask) {
        // the mask: a SpriteMask over the layers of its group (sorting range); a visible mask also draws its shape
        const ids = leavesUnder(nd.parent).filter(k => k !== nd.key).map(k => (sortOrder.get(k) || 0) + 1), front = ids.length ? Math.max(...ids) : order + 1, back = ids.length ? Math.min(...ids) - 1 : order;
        const mid = await fileIdOf(base + '|mask|' + nd.key); comp(o, 331, mid);
        D(331, mid, `SpriteMask:\n${rendererBase(o, mid, order, 10758)}  m_Sprite: ${ext(21300000, sg, 3)}\n  m_MaskAlphaCutoff: 0.2\n  m_FrontSortingLayerID: 0\n  m_BackSortingLayerID: 0\n  m_FrontSortingLayer: 0\n  m_BackSortingLayer: 0\n  m_FrontSortingOrder: ${front}\n  m_BackSortingOrder: ${back}\n  m_IsCustomRangeActive: 1\n  m_SpriteSortPoint: 0\n`);
        if (nd.mask.visible) { const sh = mk(o, 'Mask shape', { shape: true }); sh.path = `${o.path}/${sh.name}`; sh.go = await fileIdOf(base + '|go|shape|' + nd.key); sh.tr = await fileIdOf(base + '|tr|shape|' + nd.key); const rid = await fileIdOf(base + '|sr|shape|' + nd.key); comp(sh, 212, rid);
          D(212, rid, `SpriteRenderer:\n${rendererBase(sh, rid, back, 10754)}  m_Sprite: ${ext(21300000, sg, 3)}\n  m_Color: {r: 1, g: 1, b: 1, a: 1}\n  m_FlipX: 0\n  m_FlipY: 0\n  m_DrawMode: 0\n  m_Size: {x: ${n(pic.w / UNIT)}, y: ${n(pic.h / UNIT)}}\n  m_AdaptiveModeThreshold: 0.5\n  m_SpriteTileMode: 0\n  m_WasSpriteAssigned: 1\n  m_MaskInteraction: 0\n  m_SpriteSortPoint: 0\n`); }
        continue;
      }
      const rid = await fileIdOf(base + '|sr|' + nd.key); comp(o, 212, rid); o.sr = rid; const mi = maskInteraction.get(nd.key);
      D(212, rid, `SpriteRenderer:\n${rendererBase(o, rid, order + 1, fxObjs.includes(o) ? ext(2100000, fxMat, 2) : 10754)}  m_Sprite: ${ext(21300000, sg, 3)}\n  m_Color: {r: 1, g: 1, b: 1, a: ${n(first.here && first.vis[0] ? first.a[0] : 1)}}\n  m_FlipX: 0\n  m_FlipY: 0\n  m_DrawMode: 0\n  m_Size: {x: ${n(pic.w / UNIT)}, y: ${n(pic.h / UNIT)}}\n  m_AdaptiveModeThreshold: 0.5\n  m_SpriteTileMode: 0\n  m_WasSpriteAssigned: 1\n  m_MaskInteraction: ${mi ? mi.mode : 0}\n  m_SpriteSortPoint: 0\n`);
      if (fxObjs.includes(o)) { const v = series[0].get(o).fx[0], id = await fileIdOf(base + '|fx|' + nd.key); comp(o, 114, id); o.fxComp = true; // its shader values at the start
        D(114, id, `MonoBehaviour:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: ${ref(o.go)}\n  m_Enabled: 1\n  m_EditorHideFlags: 0\n  m_Script: ${ext(11500000, fxScript, 3)}\n  m_Name: \n  m_EditorClassIdentifier: \n  tintColor: {r: ${n(v.tc[0])}, g: ${n(v.tc[1])}, b: ${n(v.tc[2])}, a: 1}\n  tintAmount: ${n(v.ta)}\n  tintMode: ${n(v.tm)}\n  gray: ${n(v.gray)}\n  hue: ${n(v.hue)}\n`); }
      if (nd.skin && o.skinBones) {
        const sid = await fileIdOf(base + '|skin|' + nd.key), bones = o.skinBones.map(k => byKey.get(k)).filter(Boolean); comp(o, 114, sid);
        const rootBone = bones.find(b => !bones.includes(b.parent)) || bones[0];
        D(114, sid, `MonoBehaviour:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: ${ref(o.go)}\n  m_Enabled: 1\n  m_EditorHideFlags: 0\n  m_Script: ${ext(11500000, SPRITE_SKIN_GUID, 3)}\n  m_Name: \n  m_EditorClassIdentifier: \n  m_RootBone: ${ref(rootBone.tr)}\n  m_BoneTransforms:\n${bones.map(b => `  - ${ref(b.tr)}`).join('\n')}\n  m_Bounds:\n    m_Center: {x: ${n((pic.x0 + pic.w / 2) / UNIT)}, y: ${n(-(pic.y0 + pic.h / 2) / UNIT)}, z: 0}\n    m_Extent: {x: ${n(pic.w / UNIT)}, y: ${n(pic.h / UNIT)}, z: 0}\n  m_UseBatching: 1\n  m_AlwaysUpdate: 1\n  m_AutoRebind: 0\n`);
      }
    }
    // controllers that drive something: what they move, and how, at each spot of their box
    for (const ci of poseClips) {
      const c = G.clips[ci], o = byKey.get(c.pose.key); if (!o) continue; const ser = series[ci], R = ctrlRest(o, c);
      const targets = [], parts = [], vals = [], owner = t => t.nd && (t.nd.o || (t.nd.rig && G.byKey.get(t.nd.rig) && G.byKey.get(t.nd.rig).o)), flags = t => { const o = owner(t), P = c.pose; return (o ? ((P.addIds || []).includes(o.id) ? 8 : 0) : (P.add ? 8 : 0)) | (o && (P.snapIds || []).includes(o.id) ? 16 : 0); };
      for (const t of objs) {
        if (t === o || !t.nd || t.nd.kind === 'ctrl' || t.shape || (t.nd.skin && !t.bone)) continue; const Ls = ser.get(t) && ser.get(t).L; if (!Ls || !Ls[0]) continue;
        const a = Ls[0], pr = (Ls.some(q => Math.abs(q.x - a.x) > 1e-4 || Math.abs(q.y - a.y) > 1e-4) ? 1 : 0) | (Ls.some(q => Math.abs(((q.rot - a.rot + 540) % 360) - 180) > 0.01) ? 2 : 0) | (Ls.some(q => Math.abs(q.sx - a.sx) > 1e-4 || Math.abs(q.sy - a.sy) > 1e-4) ? 4 : 0);
        if (pr) { targets.push(t); parts.push(pr | flags(t)); }
      }
      for (let i = 0; i < c.n; i++) for (const t of targets) { const q = ser.get(t).L[i]; vals.push(n(q.x), n(q.y), n(q.rot), n(q.sx), n(q.sy)); }
      // drawings it switches: their picture, fading, shown or hidden (-1: left as it is)
      const rends = [], spr = [], looks = [];
      for (const t of objs) {
        if (!t.sr || !t.layer || t === o) continue; const v = ser.get(t); if (!v || !v.here) continue;
        const sw = !t.nd.skin && t.nd.pics.length > 1 && new Set(v.fi.filter((f, i) => v.vis[i])).size > 1, fade = v.a.some((x, i) => v.vis[i] && Math.abs(x - v.a[0]) > 0.004), show = v.vis.some(x => x !== v.vis[0]);
        if (sw || fade || show) rends.push({ t, sw, fade, show, v });
      }
      for (let i = 0; i < c.n; i++) for (const R of rends) {
        let si = -1; if (R.sw && R.v.vis[i]) { const g = spriteRef.get(`${R.t.nd.key}:${R.v.fi[i]}`); if (g) { si = spr.indexOf(g); if (si < 0) si = spr.push(g) - 1; } }
        looks.push(si, R.fade && R.v.vis[i] ? n(R.v.a[i]) : -1, R.show ? (R.v.vis[i] ? 1 : 0) : -1);
      }
      const id = await fileIdOf(base + '|ctrl|' + c.pose.key); comp(o, 114, id); // (one that only switches nothing still shows in the Scene view)
      const arr = a => a.length ? '\n' + a.map(x => `  - ${x}`).join('\n') : ' []';
      D(114, id, `MonoBehaviour:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: ${ref(o.go)}\n  m_Enabled: 1\n  m_EditorHideFlags: 0\n  m_Script: ${ext(11500000, ctrlScript, 3)}\n  m_Name: \n  m_EditorClassIdentifier: \n  targets:${arr(targets.map(t => ref(t.tr)))}\n  parts:${arr(parts)}\n  poses: '${vals.join(' ')}'\n  renderers:${arr(rends.map(R => ref(R.t.sr)))}\n  sprites:${arr(spr.map(g => ext(21300000, g, 3)))}\n  looks: '${looks.join(' ')}'\n  columns: ${c.pose.nx}\n  rows: ${c.pose.ny}\n  halfSize: {x: ${n(R.hx)}, y: ${n(R.hy)}}\n  rest: {x: ${n(R.x)}, y: ${n(R.y)}, z: 0}\n${animAtOf(o)}  weight: 1\n${ctrlLook(o)}`);
      o.ctrlComp = true;
    }
    // controllers that drive nothing (or move freely): the same script, weight 0, so they show and can be dragged in the Scene view
    for (const o of objs) {
      if (!o.nd || o.nd.kind !== 'ctrl' || o.ctrlComp) continue; const c = o.nd.o, l = L0.get(o) || { x: 0, y: 0 }, mo = c.ctype === 'custom' && c.lock ? c.lock : c.ctype || 'xy', rx = c.rx ?? c.x, ry = c.ry ?? c.y;
      const PW = worldOf(o.parent, G.clips[0], 0), TW = o.parent === rootObj ? new DOMMatrix() : PW, r0 = trs(TW.multiply(new DOMMatrix().translateSelf(rx, ry)), PW), r1 = trs(TW.multiply(new DOMMatrix().translateSelf(rx + (c.rw ?? c.range ?? 100), ry + (c.rh ?? c.range ?? 100))), PW); // its rest and box in its parent's space (the stage's, at the top)
      const id = await fileIdOf(base + '|ctrl|' + o.nd.key); comp(o, 114, id);
      D(114, id, `MonoBehaviour:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: ${ref(o.go)}\n  m_Enabled: 1\n  m_EditorHideFlags: 0\n  m_Script: ${ext(11500000, ctrlScript, 3)}\n  m_Name: \n  m_EditorClassIdentifier: \n  targets: []\n  parts: []\n  poses: ''\n  renderers: []\n  sprites: []\n  looks: ''\n  columns: ${mo === 'y' ? 1 : 9}\n  rows: ${mo === 'x' ? 1 : 9}\n  halfSize: {x: ${n(Math.abs(r1.x - r0.x))}, y: ${n(Math.abs(r1.y - r0.y))}}\n  rest: {x: ${n(r0.x)}, y: ${n(r0.y)}, z: 0}\n${animAtOf(o)}  weight: 0\n${ctrlLook(o)}`); void l;
      o.ctrlComp = true;
    }
    // particles: a ToonziParticles script with the layer's settings; it makes and sets up the Particle System
    const physScript = objs.some(o => (o.nd && o.nd.body) || o.edges) ? await guidOf('sb-shared|' + SHARED + '/ToonziPhysics.cs') : null;
    for (const o of objs) {
      const b = o.nd && o.nd.body; if (!b && !o.edges) continue; const id = await fileIdOf(base + '|phys|' + (o.nd ? o.nd.key : 'edges')); comp(o, 114, id);
      const head = `MonoBehaviour:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: ${ref(o.go)}\n  m_Enabled: 1\n  m_EditorHideFlags: 0\n  m_Script: ${ext(11500000, physScript, 3)}\n  m_Name: \n  m_EditorClassIdentifier: \n`;
      if (o.edges) { D(114, id, head + `  mode: 2\n  weight: 1\n  bounce: 0.45\n  friction: 0.3\n  drag: 0\n  velocity: {x: 0, y: 0}\n  spin: 0\n  gravity: ${n(G.physics.gravity)}\n  moving: 0\n  points: []\n  screen: {x: ${n(G.physics.w / UNIT)}, y: ${n(G.physics.h / UNIT)}}\n  walls: ${o.edges === 'box' ? 1 : 0}\n`); continue; }
      const pts = []; for (let i = 0; i + 1 < b.poly.length; i += 2) pts.push(`  - {x: ${n(b.poly[i] / UNIT)}, y: ${n(-b.poly[i + 1] / UNIT)}}`);
      D(114, id, head + `  mode: ${b.mode === 'body' ? 0 : 1}\n  weight: ${n(b.weight)}\n  mass: ${n(b.mass ?? 1)}\n  asleep: ${b.sleep ? 1 : 0}\n  falls: ${b.falls === false ? 0 : 1}\n  bounce: ${n(b.bounce)}\n  friction: ${n(b.friction)}\n  drag: ${n(b.drag)}\n  velocity: {x: ${n(b.vx / UNIT)}, y: ${n(-b.vy / UNIT)}}\n  spin: ${n(-b.spin)}\n  gravity: ${n(G.physics.gravity)}\n  moving: ${b.moving ? 1 : 0}\n  points:${pts.length ? '\n' + pts.join('\n') : ' []'}\n  screen: {x: ${n(G.physics.w / UNIT)}, y: ${n(G.physics.h / UNIT)}}\n  walls: 0\n`);
    }
    const ptcScript = objs.some(o => o.ptc) ? await guidOf('sb-shared|' + SHARED + '/ToonziParticles.cs') : null;
    for (const o of objs) {
      if (!o.ptc) continue; const v = o.nd.ps, id = await fileIdOf(base + '|ptc|' + o.nd.key); comp(o, 114, id);
      const C = c => { const [r, g, b] = U.hexRgb(c || '#ffffff'); return `{r: ${n(r / 255)}, g: ${n(g / 255)}, b: ${n(b / 255)}, a: 1}`; }, bit = x => x ? 1 : 0;
      const shapes = ['circle', 'soft', 'square', 'star', 'spark', 'ring', 'pictures'], st = v.ptShape === 'pictures' ? SB.particles.strip(v.ptSrc) : null;
      const picGuid = st ? await asset(`${root}/Sprites/${fileName(o.nd.name)} pictures.png`, G.png({ cv: st.cv }), gg => META.plain(gg, 'TextureImporter')) : null; // the pictures side by side
      D(114, id, `MonoBehaviour:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: ${ref(o.go)}\n  m_Enabled: 1\n  m_EditorHideFlags: 0\n  m_Script: ${ext(11500000, ptcScript, 3)}\n  m_Name: \n  m_EditorClassIdentifier: \n`
        + `  emitting: ${bit(series[0].get(o).em[0] !== false)}\n  burst: ${bit(v.emit === 'burst')}\n  rate: ${n(v.rate)}\n  count: ${Math.round(v.count)}\n  every: ${n(v.every)}\n  repeat: ${bit(v.repeat !== false)}\n  prewarm: ${bit(v.prewarm !== false)}\n  worldSpace: ${bit(v.ptSpace === 'world')}\n  life: ${n(v.life)}\n  lifeVariation: ${n(v.lifeVar)}\n`
        + `  speed: ${n(v.ptSpeed)}\n  speedVariation: ${n(v.speedVar)}\n  direction: ${n(v.ptDir)}\n  spread: ${n(v.ptSpread)}\n  gravity: ${n(v.ptGravity)}\n  drag: ${n(v.drag)}\n  sizeMin: ${n(v.sizeMin)}\n  sizeMax: ${n(v.sizeMax)}\n  sizeEnd: ${n(v.sizeEnd)}\n`
        + `  color: ${C(v.color)}\n  color2: ${C(v.color2)}\n  randomColor: ${bit(v.colorMode === 'random')}\n  fade: ${bit(v.fade !== false)}\n  glow: ${bit(v.ptGlow)}\n  shape: ${st ? 6 : Math.max(0, shapes.indexOf(v.ptShape === 'pictures' ? 'circle' : v.ptShape))}\n  spin: ${n(v.spin)}\n  area: ${n(v.area)}\n  bornOn: ${['circle', 'point', 'line', 'ring', 'box'].indexOf(v.ptArea || 'circle')}\n  areaHeight: ${n(v.areaH ?? v.area)}\n  seed: ${Math.round(v.seed || 1)}\n  sortingOrder: ${(sortOrder.get(o.nd.key) || 0) + 1}\n  pictures: ${st ? ext(2800000, picGuid, 3) : '{fileID: 0}'}\n  pictureCount: ${st ? st.n : 1}\n  picturesInOrder: ${bit(v.ptPick === 'life')}\n`);
    }
    // Animator on the root
    const anId = await fileIdOf(base + '|animator'); comp(rootObj, 95, anId);
    D(95, anId, `Animator:\n  serializedVersion: 3\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: ${ref(rootObj.go)}\n  m_Enabled: 1\n  m_Avatar: {fileID: 0}\n  m_Controller: ${ext(9100000, controllerGuid, 2)}\n  m_CullingMode: 0\n  m_UpdateMode: 0\n  m_ApplyRootMotion: 0\n  m_LinearVelocityBlending: 0\n  m_WarningMessage: \n  m_HasTransformHierarchy: 1\n  m_AllowConstantClipSamplingOptimization: 1\n  m_KeepAnimatorControllerStateOnDisable: 0\n`);
    // GameObjects and Transforms
    const all = [rootObj]; (function w(o) { for (const k of o.kids) { all.push(k); w(k); } })(rootObj);
    for (const o of all) {
      const l = o === rootObj || o.shape ? { x: 0, y: 0, rot: 0, sx: 1, sy: 1 } : L0.get(o), s0 = o.layer || o.ptc ? series[0].get(o) : null, active = !s0 || (s0.here && s0.vis[0]);
      const ang = l.rot * Math.PI / 180, qz = Math.sin(ang / 2), qw = Math.cos(ang / 2);
      D(1, o.go, `GameObject:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  serializedVersion: 6\n  m_Component:\n  - component: ${ref(o.tr)}\n${o.comps.map(c => `  - component: ${ref(c.id)}`).join('\n')}${o.comps.length ? '\n' : ''}  m_Layer: 0\n  m_Name: ${ystr(o.name)}\n  m_TagString: Untagged\n  m_Icon: {fileID: 0}\n  m_NavMeshLayer: 0\n  m_StaticEditorFlags: 0\n  m_IsActive: ${active ? 1 : 0}\n`);
      D(4, o.tr, `Transform:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: ${ref(o.go)}\n  serializedVersion: 2\n  m_LocalRotation: {x: 0, y: 0, z: ${n(qz)}, w: ${n(qw)}}\n  m_LocalPosition: {x: ${n(l.x)}, y: ${n(l.y)}, z: 0}\n  m_LocalScale: {x: ${n(l.sx)}, y: ${n(l.sy)}, z: 1}\n  m_ConstrainProportionsScale: 0\n  m_Children:${o.kids.length ? '\n' + o.kids.map(k => `  - ${ref(k.tr)}`).join('\n') : ' []'}\n  m_Father: ${o === rootObj ? NONE : ref(o.parent.tr)}\n  m_LocalEulerAnglesHint: {x: 0, y: 0, z: ${n(l.rot)}}\n`);
    }
    // GameObject documents first, then transforms, then the rest (Unity's own order; any order loads)
    const prefabText = HEAD + doc.sort((a, b) => rankDoc(a) - rankDoc(b)).join('');
    const prefabPath = `${root}/${title}.prefab`, prefabGuid = await asset(prefabPath, prefabText, META.prefab);

    // ---------- animation clips
    const clipGuids = [];
    for (let ci = 0; ci < G.clips.length; ci++) {
      const c = G.clips[ci]; if (c.pose) continue; // controller poses live in their StoryboardController
      const path = uniqueFile(`${root}/Animations`, fileName(c.name), '.anim'), sname = path.slice(path.lastIndexOf('/') + 1, -5);
      const g = await asset(path, clipText(c, series[ci], sname), gg => META.native(gg, 7400000)); clipGuids.push({ g, name: sname, dur: c.dur });
    }
    function clipText(c, m, name) {
      const end = arr => arr.concat([arr[arr.length - 1]]), tAt = i => Math.min(i, c.n) / fps;
      const vec3 = [], euler = [], scale = [], floats = [], pptr = [], edF = [], edE = [], bind = [], mapping = [];
      // keys that redraw the values within tol (straight between them); a value that jumps (a Hold key, a flip: more than big) holds until the next frame
      const linKeys = (vals, tol, big) => { const arr = vals.map(v => Array.isArray(v) ? v : [v]), js = big ? E.jumps(arr, big) : new Set(), k = E.keepJumps(B.simplify(arr, tol), js), INF = v => Array.isArray(v) ? v.map(() => Infinity) : Infinity;
        return k.map((i, j) => { const prev = k[j - 1], next = k[j + 1], v = vals[i], s = (a, b) => (Array.isArray(v) ? v.map((_, d) => (vals[b][d] - vals[a][d]) / (tAt(b) - tAt(a))) : (vals[b] - vals[a]) / (tAt(b) - tAt(a))); const inS = prev != null ? s(prev, i) : next != null ? s(i, next) : (Array.isArray(v) ? v.map(() => 0) : 0), outS = next != null ? s(i, next) : inS;
          const so = js.has(i) && next != null, si = prev != null && js.has(prev); return { t: tAt(i), v, inS: si ? INF(v) : inS, outS: so ? INF(v) : outS, si, so }; }); };
      const v3 = a => `{x: ${n(a[0])}, y: ${n(a[1])}, z: ${n(a[2])}}`;
      const key3 = k => `      - serializedVersion: 3\n        time: ${n(k.t)}\n        value: ${v3(k.v)}\n        inSlope: ${v3(k.inS)}\n        outSlope: ${v3(k.outS)}\n        tangentMode: 0\n        weightedMode: 0\n        inWeight: {x: 0.33333334, y: 0.33333334, z: 0.33333334}\n        outWeight: {x: 0.33333334, y: 0.33333334, z: 0.33333334}\n`;
      const key1 = (k, step) => `      - serializedVersion: 3\n        time: ${n(k.t)}\n        value: ${n(k.v)}\n        inSlope: ${step ? 'Infinity' : n(k.inS)}\n        outSlope: ${step ? 'Infinity' : n(k.outS)}\n        tangentMode: ${step ? 103 : 1 | (k.si ? 3 : 2) << 1 | (k.so ? 3 : 2) << 5}\n        weightedMode: 0\n        inWeight: 0\n        outWeight: 0\n`;
      const curveV = (keys, path) => `  - curve:\n      serializedVersion: 2\n      m_Curve:\n${keys.map(key3).join('')}      m_PreInfinity: 2\n      m_PostInfinity: 2\n      m_RotationOrder: 4\n    path: ${ystr(path)}\n`;
      const curveF = (keys, attr, path, cls, step) => `  - curve:\n      serializedVersion: 2\n      m_Curve:\n${keys.map(k => key1(k, step)).join('')}      m_PreInfinity: 2\n      m_PostInfinity: 2\n      m_RotationOrder: 4\n    attribute: ${attr}\n    path: ${ystr(path)}\n    classID: ${cls}\n    script: {fileID: 0}\n`;
      const gb = (path, attr, typeID, pptr, custom = 0, script = '{fileID: 0}') => bind.push(`    - serializedVersion: 2\n      path: ${crc32(path)}\n      attribute: ${attr}\n      script: ${script}\n      typeID: ${typeID}\n      customType: ${custom}\n      isPPtrCurve: ${pptr ? 1 : 0}\n`);
      for (const o of objs) {
        if (c.pose && o.nd && o.nd.kind === 'ctrl') continue; // a pose never moves the controllers
        const P = props.get(o), s = m.get(o); if (!P || !P.size) continue; const l0 = L0.get(o), Ls = end(s.L.map(l => l || l0));
        if (P.has('pos')) { const k = linKeys(Ls.map(l => [l.x, l.y, 0]), 1e-4, 0.02); vec3.push(curveV(k, o.path)); ['x', 'y', 'z'].forEach((a, d) => edF.push(curveF(k.map(x => ({ t: x.t, v: x.v[d], inS: x.inS[d], outS: x.outS[d], si: x.si, so: x.so })), `m_LocalPosition.${a}`, o.path, 4))); gb(o.path, 1, 4);
          if (o.ctrlComp && ctrlScript) { const scr = ext(11500000, ctrlScript, 3); ['x', 'y'].forEach((a, d) => { const cv = curveF(k.map(x => ({ t: x.t, v: x.v[d], inS: x.inS[d], outS: x.outS[d], si: x.si, so: x.so })), `animAt.${a}`, o.path, 114).replace('    script: {fileID: 0}\n', `    script: ${scr}\n`); floats.push(cv); edF.push(cv); gb(o.path, crc32(`animAt.${a}`), 114, false, 0, scr); }); } } // StoryboardController.animAt: where this animation puts it
        if (P.has('rot')) { const r = B.unwrap(Ls.map(l => l.rot)), k = linKeys(r.map(z => [0, 0, z]), 0.01, 5); euler.push(curveV(k, o.path)); ['x', 'y', 'z'].forEach((a, d) => { const ks = k.map(x => ({ t: x.t, v: x.v[d], inS: x.inS[d], outS: x.outS[d], si: x.si, so: x.so })); edF.push(curveF(ks, `localEulerAnglesRaw.${a}`, o.path, 4)); edE.push(curveF(ks, `m_LocalEulerAngles.${a}`, o.path, 4)); }); gb(o.path, 4, 4); }
        if (P.has('scale')) { const k = linKeys(Ls.map(l => [l.sx, l.sy, 1]), 1e-4, 0.05); scale.push(curveV(k, o.path)); ['x', 'y', 'z'].forEach((a, d) => edF.push(curveF(k.map(x => ({ t: x.t, v: x.v[d], inS: x.inS[d], outS: x.outS[d], si: x.si, so: x.so })), `m_LocalScale.${a}`, o.path, 4))); gb(o.path, 3, 4); }
        if (P.has('active')) { const vis = end(s.vis), ks = vis.map((v, i) => i).filter(i => i === 0 || i === vis.length - 1 || vis[i] !== vis[i - 1]).map(i => ({ t: tAt(i), v: vis[i] ? 1 : 0 })); const cv = curveF(ks, 'm_IsActive', o.path, 1, true); floats.push(cv); edF.push(cv); gb(o.path, crc32('m_IsActive'), 1); }
        if (P.has('emit')) { const em = end(s.em), ks = em.map((v, i) => i).filter(i => i === 0 || i === em.length - 1 || em[i] !== em[i - 1]).map(i => ({ t: tAt(i), v: em[i] ? 1 : 0 })), scr = ext(11500000, ptcScript, 3);
          const cv = curveF(ks, 'emitting', o.path, 114, true).replace('    script: {fileID: 0}\n', `    script: ${scr}\n`); floats.push(cv); edF.push(cv); gb(o.path, crc32('emitting'), 114, false, 0, scr); } // ToonziParticles.emitting
        if (s.fx && o.fxComp) { const scr = ext(11500000, fxScript, 3); for (const [k, get, step] of FXF) { if (!P.has('fx:' + k)) continue; // ToonziSpriteFX fields
          const vals = end(s.fx.map(get)), ks = step ? vals.map((v, i) => i).filter(i => i === 0 || i === vals.length - 1 || vals[i] !== vals[i - 1]).map(i => ({ t: tAt(i), v: vals[i] })) : linKeys(vals, k === 'hue' ? 0.05 : 5e-4, k === 'hue' ? 20 : 0.1);
          const cv = curveF(ks, k, o.path, 114, !!step).replace('    script: {fileID: 0}\n', `    script: ${scr}\n`); floats.push(cv); edF.push(cv); gb(o.path, crc32(k), 114, false, 0, scr); } }
        if (P.has('alpha') && o.sr) { const k = linKeys(end(s.a), 0.002, 0.2); const cv = curveF(k, 'm_Color.a', o.path, 212); floats.push(cv); edF.push(cv); gb(o.path, crc32('m_Color.a'), 212); }
        if (P.has('sprite') && o.sr) {
          const ks = E.picKeys(c.tracks.get(o.nd.key), c.n, fps).concat([[c.n / fps, null]]); ks[ks.length - 1][1] = ks[ks.length - 2][1]; // morph in-betweens at their own moments; a last key holds to the end
          const items = ks.map(([t, f]) => { const g = spriteRef.get(`${o.nd.key}:${f}`) || spriteRef.get(`${o.nd.key}:${o.nd.pics[0].f}`); mapping.push(`    - ${ext(21300000, g, 3)}`); return `    - time: ${n(t)}\n      value: ${ext(21300000, g, 3)}\n`; });
          pptr.push(`  - curve:\n${items.join('')}    attribute: m_Sprite\n    path: ${ystr(o.path)}\n    classID: 212\n    script: {fileID: 0}\n`); gb(o.path, 0, 212, true, 23);
        }
      }
      const list = a => a.length ? '\n' + a.join('') : ' []\n';
      return `${HEAD}--- !u!74 &7400000\nAnimationClip:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_Name: ${ystr(name)}\n  serializedVersion: 6\n  m_Legacy: 0\n  m_Compressed: 0\n  m_UseHighQualityCurve: 1\n  m_RotationCurves: []\n  m_CompressedRotationCurves: []\n  m_EulerCurves:${list(euler)}  m_PositionCurves:${list(vec3)}  m_ScaleCurves:${list(scale)}  m_FloatCurves:${list(floats)}  m_PPtrCurves:${list(pptr)}  m_SampleRate: ${fps}\n  m_WrapMode: 0\n  m_Bounds:\n    m_Center: {x: 0, y: 0, z: 0}\n    m_Extent: {x: 0, y: 0, z: 0}\n  m_ClipBindingConstant:\n    genericBindings:${list(bind)}    pptrCurveMapping:${mapping.length ? '\n' + mapping.join('\n') + '\n' : ' []\n'}  m_AnimationClipSettings:\n    serializedVersion: 2\n    m_AdditiveReferencePoseClip: {fileID: 0}\n    m_AdditiveReferencePoseTime: 0\n    m_StartTime: 0\n    m_StopTime: ${n(c.dur)}\n    m_OrientationOffsetY: 0\n    m_Level: 0\n    m_CycleOffset: 0\n    m_HasAdditiveReferencePose: 0\n    m_LoopTime: 1\n    m_LoopBlend: 0\n    m_LoopBlendOrientation: 0\n    m_LoopBlendPositionY: 0\n    m_LoopBlendPositionXZ: 0\n    m_KeepOriginalOrientation: 0\n    m_KeepOriginalPositionY: 1\n    m_KeepOriginalPositionXZ: 0\n    m_HeightFromFeet: 0\n    m_Mirror: 0\n  m_EditorCurves:${list(edF)}  m_EulerEditorCurves:${list(edE)}  m_HasGenericRootTransform: 0\n  m_HasMotionFloatCurves: 0\n  m_Events: []\n`;
    }

    // ---------- animator controller: one state per screen, the first plays by default
    const smId = await fileIdOf(base + '|sm'), states = await Promise.all(clipGuids.map(async (c, i) => ({ id: await fileIdOf(base + '|state|' + i + c.name), c })));
    let ctl = `${HEAD}--- !u!91 &9100000\nAnimatorController:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_Name: ${ystr(title)}\n  serializedVersion: 5\n  m_AnimatorParameters: []\n  m_AnimatorLayers:\n  - serializedVersion: 5\n    m_Name: Base Layer\n    m_StateMachine: ${ref(smId)}\n    m_Mask: {fileID: 0}\n    m_Motions: []\n    m_Behaviours: []\n    m_BlendingMode: 0\n    m_SyncedLayerIndex: -1\n    m_DefaultWeight: 0\n    m_IKPass: 0\n    m_SyncedLayerAffectsTiming: 0\n    m_Controller: {fileID: 9100000}\n`;
    states.forEach(({ id, c }, i) => { ctl += `--- !u!1102 &${id}\nAnimatorState:\n  serializedVersion: 6\n  m_ObjectHideFlags: 1\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_Name: ${ystr(c.name)}\n  m_Speed: 1\n  m_CycleOffset: 0\n  m_Transitions: []\n  m_StateMachineBehaviours: []\n  m_Position: {x: 50, y: ${50 + i * 60}, z: 0}\n  m_IKOnFeet: 0\n  m_WriteDefaultValues: 1\n  m_Mirror: 0\n  m_SpeedParameterActive: 0\n  m_MirrorParameterActive: 0\n  m_CycleOffsetParameterActive: 0\n  m_TimeParameterActive: 0\n  m_Motion: ${ext(7400000, c.g, 2)}\n  m_Tag: \n  m_SpeedParameter: \n  m_MirrorParameter: \n  m_CycleOffsetParameter: \n  m_TimeParameter: \n`; });
    ctl += `--- !u!1107 &${smId}\nAnimatorStateMachine:\n  serializedVersion: 6\n  m_ObjectHideFlags: 1\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_Name: Base Layer\n  m_ChildStates:\n${states.map(({ id }, i) => `  - serializedVersion: 1\n    m_State: ${ref(id)}\n    m_Position: {x: 300, y: ${60 + i * 60}, z: 0}\n`).join('')}  m_ChildStateMachines: []\n  m_AnyStateTransitions: []\n  m_EntryTransitions: []\n  m_StateMachineTransitions: {}\n  m_StateMachineBehaviours: []\n  m_AnyStatePosition: {x: 50, y: 20, z: 0}\n  m_EntryPosition: {x: 50, y: 120, z: 0}\n  m_ExitPosition: {x: 800, y: 120, z: 0}\n  m_ParentStateMachinePosition: {x: 800, y: 20, z: 0}\n  m_DefaultState: ${ref(states[0].id)}\n`;
    const ctlGuid = await asset(`${root}/${title}.controller`, ctl, gg => META.native(gg, 9100000)); if (ctlGuid !== controllerGuid) throw new Error('controller guid');

    // ---------- a scene: the prefab and an orthographic camera on the screen
    const bg = SB.bake.rgba(screens[0].proj.bg || '#ffffff'), camGo = await fileIdOf(base + '|camgo'), camTr = await fileIdOf(base + '|camtr'), cam = await fileIdOf(base + '|cam'), inst = await fileIdOf(base + '|inst');
    const scene = `${HEAD}--- !u!29 &1\nOcclusionCullingSettings:\n  m_ObjectHideFlags: 0\n  serializedVersion: 2\n  m_OcclusionBakeSettings:\n    smallestOccluder: 5\n    smallestHole: 0.25\n    backfaceThreshold: 100\n  m_SceneGUID: 00000000000000000000000000000000\n  m_OcclusionCullingData: {fileID: 0}\n--- !u!104 &2\nRenderSettings:\n  m_ObjectHideFlags: 0\n  serializedVersion: 9\n  m_Fog: 0\n  m_AmbientMode: 3\n  m_SkyboxMaterial: {fileID: 0}\n--- !u!1 &${camGo}\nGameObject:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  serializedVersion: 6\n  m_Component:\n  - component: ${ref(camTr)}\n  - component: ${ref(cam)}\n  m_Layer: 0\n  m_Name: Main Camera\n  m_TagString: MainCamera\n  m_Icon: {fileID: 0}\n  m_NavMeshLayer: 0\n  m_StaticEditorFlags: 0\n  m_IsActive: 1\n--- !u!4 &${camTr}\nTransform:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: ${ref(camGo)}\n  serializedVersion: 2\n  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}\n  m_LocalPosition: {x: 0, y: 0, z: -10}\n  m_LocalScale: {x: 1, y: 1, z: 1}\n  m_ConstrainProportionsScale: 0\n  m_Children: []\n  m_Father: {fileID: 0}\n  m_LocalEulerAnglesHint: {x: 0, y: 0, z: 0}\n--- !u!20 &${cam}\nCamera:\n  m_ObjectHideFlags: 0\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: ${ref(camGo)}\n  m_Enabled: 1\n  serializedVersion: 2\n  m_ClearFlags: 2\n  m_BackGroundColor: {r: ${n(bg[0])}, g: ${n(bg[1])}, b: ${n(bg[2])}, a: 1}\n  m_projectionMatrixMode: 1\n  m_NormalizedViewPortRect:\n    serializedVersion: 2\n    x: 0\n    y: 0\n    width: 1\n    height: 1\n  near clip plane: 0.3\n  far clip plane: 1000\n  field of view: 60\n  orthographic: 1\n  orthographic size: ${n(H0 / 2 / UNIT)}\n  m_Depth: -1\n  m_CullingMask:\n    serializedVersion: 2\n    m_Bits: 4294967295\n  m_RenderingPath: -1\n  m_TargetTexture: {fileID: 0}\n  m_TargetDisplay: 0\n  m_TargetEye: 3\n  m_HDR: 1\n  m_AllowMSAA: 1\n  m_AllowDynamicResolution: 0\n  m_ForceIntoRT: 0\n  m_OcclusionCulling: 1\n  m_StereoConvergence: 10\n  m_StereoSeparation: 0.022\n--- !u!1001 &${inst}\nPrefabInstance:\n  m_ObjectHideFlags: 0\n  serializedVersion: 2\n  m_Modification:\n    serializedVersion: 3\n    m_TransformParent: {fileID: 0}\n    m_Modifications:\n    - target: ${ext(rootObj.go, prefabGuid, 3)}\n      propertyPath: m_Name\n      value: ${ystr(rootObj.name)}\n      objectReference: {fileID: 0}\n    m_RemovedComponents: []\n    m_RemovedGameObjects: []\n    m_AddedGameObjects: []\n    m_AddedComponents: []\n  m_SourcePrefab: ${ext(100100000, prefabGuid, 3)}\n--- !u!1660057539 &9223372036854775807\nSceneRoots:\n  m_ObjectHideFlags: 0\n  m_Roots:\n  - ${ref(camTr)}\n  - ${ref(inst)}\n`;
    await asset(`${root}/${title}.unity`, scene, gg => META.plain(gg, 'DefaultImporter'));
    // the rig helper, only when something bends
    const skinned = objs.some(o => o.nd && o.nd.skin);
    const ctrls = objs.some(o => o.ctrlComp);
    if (skinned || ctrls || objs.some(o => o.ptc) || physScript) await shared(SHARED, null, META.folder); // one folder for the shared scripts, whatever the export
    if (skinned) {
      await shared(SHARED + '/Editor', null, META.folder);
      await shared(SHARED + '/Editor/StoryboardRigSetup.cs', RIG_CS, META.script);
      await shared(SHARED + '/Editor/StoryboardStudio.Editor.asmdef', RIG_ASMDEF, gg => META.plain(gg, 'AssemblyDefinitionImporter'));
    }
    if (ctrls) await shared(SHARED + '/StoryboardController.cs', CTRL_CS, META.script);
    if (objs.some(o => o.ptc)) await shared(SHARED + '/ToonziParticles.cs', PTC_CS, META.script);
    if (physScript) await shared(SHARED + '/ToonziPhysics.cs', PHYS_CS, META.script);
    await asset(`${root}/README.txt`, readme(title, clipGuids.map(c => c.name), objs), gg => META.plain(gg, 'TextScriptImporter'));

    // ---------- the package
    const tips = G.nodes.some(nd => nd.skin) ? ['Bending layers use Sprite Skin: the Unity project needs the 2D Animation package (Window › Package Manager).'] : [];
    if (G.physics && G.physics.keys.size) tips.push(`Physics: ${G.physics.keys.size} layer${G.physics.keys.size === 1 ? '' : 's'} get Unity 2D physics (ToonziPhysics adds a Rigidbody2D and a collider when the game starts)${G.physics.notes.length ? '; as keyframes: ' + G.physics.notes.join(', ') : ''}.`);
    else if (G.physics && G.physics.notes.length) tips.push(`Physics as keyframes: ${G.physics.notes.join(', ')}.`);
    if (G.flat) tips.push(`Frame by frame: ${G.nodes.reduce((t, nd) => t + (nd.pics ? nd.pics.length : 0), 0)} different pictures in all.`);
    if (opt.raw) return { assets, root, warnings: [...warnings], baked: G.baked, still: G.still, tips }; // buildGroups packs several of these together
    if (opt.prog) opt.prog(0.92, 'Packing…');
    const blob = await packOf(assets);
    // the same assets as files, for writing straight into a Unity project (js/io/gamelink.js): each with its .meta, folders too
    const project = projectOf(assets, [root]);
    return { files: [{ name: `${U.slug(base)}.unitypackage`, blob }], warnings: [...warnings], baked: G.baked, still: G.still, tips, project };
  }
  const rankDoc = d => { const m = d.match(/^--- !u!(\d+)/), c = m ? +m[1] : 0; return c === 1 ? 0 : c === 4 ? 1 : 2; };
  const readme = (title, clips, objs) => `${title}: exported from Toonzi 2D for Unity (2022.3 or newer).

Open ${title}.unity, or drag ${title}.prefab into your scene. Its Animator has one state per screen:
${clips.map(c => '  - ' + c).join('\n')}
Play one from a script: GetComponent<Animator>().Play("${clips[0]}");

Layers are SpriteRenderers (Order in Layer follows the layer order), masks are Sprite Masks,
${objs.some(o => o.bone) ? 'bones are GameObjects under the rig (move or rotate them to pose it), ' : ''}controllers are empty GameObjects.
Controllers that drive something have a StoryboardController: move them (drag them in the Scene view, in Play mode
too, animate them or set their position from a script) and the rig follows, like in Toonzi 2D. Their box
shows as a gizmo, so you see them in the editor and not in the game.
${objs.some(o => o.nd && o.nd.skin) ? 'Layers that bend with the rig use Sprite Skin (2D Animation package). If they show unbent, run\nTools > Toonzi 2D > Set Up Sprite Rigs once.\n' : ''}100 pixels = 1 unit.
`;
  /** A .unitypackage of these assets (a gzipped tar: <guid>/pathname, <guid>/asset.meta, <guid>/asset). */
  async function packOf(assets) {
    const entries = [];
    for (const a of assets) {
      entries.push({ name: `${a.guid}/pathname`, data: te.encode(a.path) }, { name: `${a.guid}/asset.meta`, data: te.encode(a.meta) });
      if (a.data != null) entries.push({ name: `${a.guid}/asset`, data: typeof a.data === 'string' ? te.encode(a.data) : a.data });
    }
    return gzip(tar(entries));
  }
  const projectOf = (assets, own) => ({ own, files: assets.flatMap(a => [a.data != null ? { path: a.path, data: a.data } : { path: a.path, dir: true }, { path: a.path + '.meta', data: a.meta }]) });

  /** Groups of screens (Screen › Group: a character, an enemy…), each its own prefab with its own Animator Controller
      (one state per screen and rig action), all in one package: Assets/<folder>/<project>/<group>/. */
  async function buildGroups(groups, opt) {
    const sub = String(opt.folder || '').split('/').filter(Boolean).map(fileName).join('/'), base = opt.base || 'animation', parent = 'Assets/' + (sub ? sub + '/' : '') + fileName(opt.title || base);
    const assets = [{ path: parent, data: null, meta: '', guid: await guidOf(base + '|' + parent) }], seen = new Set([parent]), warnings = new Set(), baked = [], still = [], tips = new Set(), used = new Set();
    assets[0].meta = META.folder(assets[0].guid);
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i]; let name = fileName(g.name); while (used.has(name.toLowerCase())) name += ' 2'; used.add(name.toLowerCase());
      const r = await build(g.screens, Object.assign({}, opt, { title: name, root: parent + '/' + name, raw: true, prog: opt.prog ? (f, m) => opt.prog((i + Math.min(1, f)) / groups.length, `${name}: ${m || ''}`) : null }));
      for (const a of r.assets) if (!seen.has(a.path)) { seen.add(a.path); assets.push(a); }
      r.warnings.forEach(w => warnings.add(`${name}: ${w}`)); baked.push(...r.baked.map(b => `${name} › ${b}`)); still.push(...r.still.map(b => `${name} › ${b}`)); r.tips.forEach(t => tips.add(t));
    }
    if (opt.prog) opt.prog(0.95, 'Packing…');
    return { files: [{ name: `${U.slug(base)}.unitypackage`, blob: await packOf(assets) }], warnings: [...warnings], baked, still, tips: [...tips], project: projectOf(assets, [parent]) };
  }

  // ---------- updating an Animator Controller that is already in the project, without losing your work on it
  /** Merge a freshly exported controller (fresh) into the one already in the project (old): your parameters, layers,
      transitions, extra states and positions stay; a state for each new animation is added, and the states of the
      animations the export no longer makes (their clip ids in gone) are removed with the transitions into them.
      Animations are matched by their clip's guid (each clip keeps its guid from export to export). */
  function mergeController(old, fresh, gone = []) {
    const docs = t => t.split(/(?=^--- !u!)/m), head = t => docs(t)[0].startsWith('--- !u!') ? '' : docs(t)[0], body = t => docs(t).filter(d => d.startsWith('--- !u!'));
    const idOf = d => (/^--- !u!\d+ &(-?\d+)/.exec(d) || [])[1], cls = d => +(/^--- !u!(\d+)/.exec(d) || [])[1];
    const motion = d => (/\n  m_Motion: \{fileID: -?\d+, guid: ([0-9a-f]{32})/.exec(d) || [])[1];
    const O = body(old), F = body(fresh); if (!O.length || !F.length || !O.some(d => cls(d) === 91)) return fresh; // not a controller we understand: the fresh one
    const oldStates = O.filter(d => cls(d) === 1102), haveG = new Set(oldStates.map(motion).filter(Boolean)), goneG = new Set(gone);
    const removed = new Set(oldStates.filter(d => goneG.has(motion(d)) && !F.some(f => cls(f) === 1102 && motion(f) === motion(d))).map(idOf));
    const addStates = F.filter(d => cls(d) === 1102 && motion(d) && !haveG.has(motion(d)));
    const oldIds = new Set(O.map(idOf)); let out = O.slice();
    // remove: the gone states, the transitions into them (and the lists that pointed at those transitions)
    if (removed.size) {
      const deadT = new Set(out.filter(d => (cls(d) === 1101 || cls(d) === 1109) && [...removed].some(id => new RegExp(`\\n  m_DstState: \\{fileID: ${id}\\}`).test(d))).map(idOf));
      out = out.filter(d => !removed.has(idOf(d)) && !deadT.has(idOf(d))).map(d => {
        let x = d; for (const id of [...removed, ...deadT]) x = x.replace(new RegExp(`\\n  - serializedVersion: 1\\n    m_State: \\{fileID: ${id}\\}\\n    m_Position: \\{[^}]*\\}`, 'g'), '').replace(new RegExp(`\\n  - \\{fileID: ${id}\\}`, 'g'), '');
        return x.replace(/(\n  m_(?:ChildStates|Transitions|AnyStateTransitions|EntryTransitions):)\n(?!  -)/g, '$1 []\n');
      });
    }
    // add: the new states, into the first state machine (the base layer's)
    if (addStates.length) {
      const smI = out.findIndex(d => cls(d) === 1107); if (smI < 0) return fresh;
      let sm = out[smI]; const n0 = (sm.match(/\n    m_State: /g) || []).length;
      const add = addStates.map((d, k) => { let id = idOf(d); while (oldIds.has(id)) id = String(BigInt(id) + 1n); oldIds.add(id); return { d: d.replace(/^(--- !u!1102 &)-?\d+/, '$1' + id), id, k }; });
      const rows = add.map(({ id, k }) => `  - serializedVersion: 1\n    m_State: {fileID: ${id}}\n    m_Position: {x: 300, y: ${60 + (n0 + k) * 60}, z: 0}\n`).join('');
      sm = /\n  m_ChildStates: \[\]\n/.test(sm) ? sm.replace(/\n  m_ChildStates: \[\]\n/, `\n  m_ChildStates:\n${rows}`) : sm.replace(/(\n  m_ChildStates:\n(?:  [ -].*\n)*)/, `$1${rows}`);
      out[smI] = sm; out.splice(smI, 0, ...add.map(a => a.d));
    }
    // the default state, if it was removed: the first one left
    const smI = out.findIndex(d => cls(d) === 1107);
    if (smI >= 0) { const m = /\n  m_DefaultState: \{fileID: (-?\d+)\}/.exec(out[smI]); if (m && removed.has(m[1])) { const first = /\n    m_State: \{fileID: (-?\d+)\}/.exec(out[smI]); out[smI] = out[smI].replace(m[0], `\n  m_DefaultState: {fileID: ${first ? first[1] : 0}}`); } }
    return head(old) + out.join('');
  }
  /** The guid every export gives a clip at that path (so gamelink can tell which states were ours). */
  const clipGuid = (base, path) => guidOf(base + '|' + path);

  SB.unity = { build, buildGroups, mergeController, clipGuid, crc32, tar };
})(window.SB);
