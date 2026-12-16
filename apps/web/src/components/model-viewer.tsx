'use client';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/i18n';

/**
 * Vista 3D de un modelo GLB (glTF binario) con three.js: girar, acercar y desplazar.
 * Solo muestra el archivo tal como se subió; no calcula ni modifica medidas.
 */
export function ModelViewer({ url, title }: { url: string; title: string }) {
  const { d } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const THREE = await import('three');
      const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const el = box.current;
      if (!el || disposed) return;
      const w = el.clientWidth || 600;
      const h = el.clientHeight || 380;
      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(w, h);
      el.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#f8fafc');
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 2.2));
      const sun = new THREE.DirectionalLight(0xffffff, 1.6);
      sun.position.set(3, 6, 4);
      scene.add(sun);
      const camera = new THREE.PerspectiveCamera(45, w / h, 0.01, 10000);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      let frame = 0;
      const loop = () => {
        frame = requestAnimationFrame(loop);
        controls.update();
        renderer.render(scene, camera);
      };
      cleanup = () => {
        cancelAnimationFrame(frame);
        controls.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
      try {
        const gltf = await new GLTFLoader().loadAsync(url);
        if (disposed) return cleanup();
        scene.add(gltf.scene);
        // Encuadre automático según el tamaño del modelo.
        const b = new THREE.Box3().setFromObject(gltf.scene);
        const size = b.getSize(new THREE.Vector3()).length() || 1;
        const center = b.getCenter(new THREE.Vector3());
        controls.target.copy(center);
        camera.position.copy(center).add(new THREE.Vector3(size * 0.7, size * 0.5, size * 0.9));
        camera.near = size / 1000;
        camera.far = size * 100;
        camera.updateProjectionMatrix();
        loop();
        setState('ready');
      } catch {
        if (!disposed) setState('error');
      }
    })().catch(() => !disposed && setState('error'));
    return () => {
      disposed = true;
      cleanup();
    };
  }, [url]);

  return (
    <div>
      <div ref={box} role="img" aria-label={`${d.configs.viewer3d}: ${title}`} data-state={state} className="relative h-96 w-full overflow-hidden rounded-md border border-slate-200 bg-slate-50">
        {state === 'loading' && <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">{d.common.loading}</p>}
        {state === 'error' && <p className="absolute inset-0 flex items-center justify-center text-sm text-red-700">{d.errors.UNKNOWN}</p>}
      </div>
      <p className="mt-2 text-xs text-slate-500">{d.configs.viewer3dHint}</p>
    </div>
  );
}

/** Sección «Vista 3D» de una ficha: muestra el primer GLB; si solo hay SketchUp, lo explica. */
export function Model3DSection({
  files,
  title,
  urlFor,
}: {
  files: Array<{ id: string; fileType: string; mimeType: string }>;
  title: string;
  urlFor: (linkId: string) => Promise<string>;
}) {
  const { d } = useI18n();
  const glb = files.find((f) => f.fileType === 'MODEL_3D' && f.mimeType === 'model/gltf-binary');
  const skp = files.some((f) => f.fileType === 'MODEL_3D' && f.mimeType !== 'model/gltf-binary');
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (glb) urlFor(glb.id).then(setUrl).catch(() => setUrl(null));
  }, [glb?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">{d.configs.viewer3d}</h3>
      {glb ? url ? <ModelViewer url={url} title={title} /> : <p className="text-sm text-slate-500">{d.common.loading}</p> : <p className="text-sm text-slate-500">{skp ? d.configs.viewer3dSkpOnly : d.configs.viewer3dNone}</p>}
    </div>
  );
}
