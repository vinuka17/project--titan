import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

/**
 * Detects software WebGL rasterizers (SwiftShader, llvmpipe, WARP)
 * from the WebGL2 renderer string so rendering cost adapts gracefully
 * without altering scene content or gameplay logic.
 */
export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

/**
 * Production GLTF/GLB + Draco + KTX2 asset pipeline.
 * Preserves skeletal rigging via SkeletonUtils.clone so multiple animated
 * bots and showcase characters render reliably without broken bone bindings.
 */
export class AssetPipeline {
  private readonly manager = new THREE.LoadingManager();
  private readonly gltfLoader: GLTFLoader;
  private readonly dracoLoader: DRACOLoader;
  private readonly ktx2Loader: KTX2Loader;
  private readonly modelCache = new Map<string, GLTF>();
  private readonly pendingLoads = new Map<string, Promise<GLTF>>();

  constructor(renderer: THREE.WebGLRenderer) {
    this.dracoLoader = new DRACOLoader(this.manager);
    this.dracoLoader.setDecoderPath(
      'https://www.gstatic.com/draco/versioned/decoders/1.5.6/'
    );

    this.ktx2Loader = new KTX2Loader(this.manager);
    this.ktx2Loader.detectSupport(renderer);

    this.gltfLoader = new GLTFLoader(this.manager);
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
  }

  public async loadGLB(
    url: string,
    options?: {
      castShadow?: boolean;
      receiveShadow?: boolean;
      envMapIntensity?: number;
    }
  ): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
    const castShadow = options?.castShadow ?? true;
    const receiveShadow = options?.receiveShadow ?? true;
    const envIntensity = options?.envMapIntensity ?? 1.0;

    let gltf = this.modelCache.get(url);
    if (!gltf) {
      let pending = this.pendingLoads.get(url);
      if (!pending) {
        pending = this.gltfLoader.loadAsync(url).then((loaded) => {
          this.modelCache.set(url, loaded);
          this.pendingLoads.delete(url);
          return loaded;
        });
        this.pendingLoads.set(url, pending);
      }
      gltf = await pending;
    }

    const cloned = cloneSkinned(gltf.scene) as THREE.Group;
    cloned.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
        mesh.visible = true;
        if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
          mesh.frustumCulled = false;
        }
        const mats = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        for (const mat of mats) {
          if (mat && 'envMapIntensity' in mat) {
            (mat as THREE.MeshStandardMaterial).envMapIntensity = envIntensity;
          }
        }
      }
    });

    return {
      scene: cloned,
      animations: gltf.animations,
    };
  }

  public dispose(): void {
    this.pendingLoads.clear();
    this.modelCache.clear();
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
  }
}
