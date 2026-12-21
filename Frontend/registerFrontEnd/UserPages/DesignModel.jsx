import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import modelUrl from '../assets/models/products.glb?url';

// Reuse the original product assets without importing the old application.
export default function DesignModel({ modelName, image, scale, x, y }) {
  const host = useRef(null);
  const sceneRef = useRef(null);
  const [error,setError] = useState('');
  const [ready,setReady] = useState(false);
  useEffect(()=>{
    let renderer, controls, observer, frame, scene, disposed=false;
    setReady(false); setError('');
    try {
      renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
      host.current.appendChild(renderer.domElement);
      scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40,1,.01,1000);
      camera.position.set(2,2,3);
      controls=new OrbitControls(camera,renderer.domElement);
      controls.enableDamping=true;
      scene.add(new THREE.HemisphereLight(0xffffff,0x5c4230,2));
      const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(3,5,4);scene.add(light);
      const resize=()=>{if(!host.current)return;const w=host.current.clientWidth,h=host.current.clientHeight;renderer.setSize(w,h);camera.aspect=w/Math.max(h,1);camera.updateProjectionMatrix();};
      observer=new ResizeObserver(resize);observer.observe(host.current);resize();
      new GLTFLoader().load(modelUrl, gltf=>{
        if(disposed){gltf.scene.traverse(o=>{o.geometry?.dispose();if(o.material){[].concat(o.material).forEach(m=>m.dispose());}});return;}
        scene.add(gltf.scene);
        for(const node of gltf.scene.children) node.visible=node.name===modelName;
        const object=gltf.scene.getObjectByName(modelName);
        if(!object){setError('This product model is not available.');return;}
        const box=new THREE.Box3().setFromObject(object),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
        const distance=Math.max(size.x,size.y,size.z,0.1)*2.4;
        controls.target.copy(center);camera.position.copy(center).add(new THREE.Vector3(distance,distance*.65,distance));camera.near=distance/100;camera.far=distance*100;camera.updateProjectionMatrix();controls.update();
        const meshes=[];object.traverse(o=>{if(o.isMesh&&!Array.isArray(o.material)){o.material=o.material.clone();meshes.push({mesh:o,original:o.material.map});}});
        sceneRef.current={meshes};setReady(true);
      },undefined,()=>{if(!disposed)setError('The 3D model could not be loaded.');});
      const render=()=>{if(disposed)return;controls.update();renderer.render(scene,camera);frame=requestAnimationFrame(render);};render();
    }catch{setError('3D preview is unavailable on this device.');}
    return()=>{disposed=true;sceneRef.current=null;cancelAnimationFrame(frame);observer?.disconnect();controls?.dispose();scene?.traverse(o=>{o.geometry?.dispose();if(o.material)[].concat(o.material).forEach(m=>m.dispose());});renderer?.dispose();renderer?.domElement.remove();};
  },[modelName]);
  useEffect(()=>{
    if(!ready||!image||!sceneRef.current)return;
    const model=sceneRef.current;let stopped=false,texture;
    new THREE.TextureLoader().load(image,t=>{
      if(stopped){t.dispose();return;}
      texture=t; t.colorSpace=THREE.SRGBColorSpace;t.flipY=false;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
      const repeat=100/Math.max(scale,10);t.repeat.set(repeat,repeat);t.offset.set(-(x/100)*(repeat-1),-(y/100)*(repeat-1));
      model.meshes.forEach(({mesh})=>{mesh.material.map=t;mesh.material.needsUpdate=true;});
    });
    return()=>{stopped=true;model.meshes.forEach(({mesh,original})=>{mesh.material.map=original;mesh.material.needsUpdate=true;});texture?.dispose();};
  },[ready,image,scale,x,y,modelName]);
  return <><div ref={host} className="bb-customer-model" aria-label="Interactive 3D product preview"/>{error&&<p role="status">{error} The flat artwork preview is still available.</p>}</>;
}
