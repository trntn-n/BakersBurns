import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Dropzone from 'react-dropzone';
import { ToastContainer, toast } from 'react-toastify';
import { adminApi } from '../config/axios';
import PhotoEditor from './photoEditor';
import { MAX_IMAGE_BYTES, MAX_QUEUE_FILES, normalizeGalleryName, expectedFilename,
  galleryError, runGalleryBatch } from './galleryBatch';
import 'react-toastify/dist/ReactToastify.css';
import './GalleryManager.css';

const endpoint = '/admin-gallery-routes';
const accept = { 'image/jpeg': ['.jpg','.jpeg'], 'image/png': ['.png'], 'image/webp': ['.webp'], 'image/gif': ['.gif'], 'image/avif': ['.avif'] };
const route = (action, filename) => endpoint + '/' + action + (filename ? '/' + encodeURIComponent(filename) : '');
const button = (kind = 'secondary') => 'bb-admin-gallery-button bb-admin-gallery-button--' + kind;
const imageUrl = item => {
  const base = String(import.meta.env.VITE_BACKEND || '').replace(/\/+$/, '');
  return base + '/galleryuploads/' + encodeURIComponent(item.filename) +
    (item.modifiedAt ? '?v=' + encodeURIComponent(item.modifiedAt) : '');
};
const formatBytes = bytes => {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0 || bytes == null) return 'Unknown size';
  return value >= 1024 * 1024 ? (value / (1024 * 1024)).toFixed(1) + ' MiB'
    : value >= 1024 ? (value / 1024).toFixed(1) + ' KiB' : value + ' B';
};
const formatDate = value => value && !Number.isNaN(new Date(value).getTime()) ? new Date(value).toLocaleDateString() : 'Unknown date';
const stem = filename => filename.replace(/\.[^/.]+$/, '');

function Dialog({ title, children, onClose, busy = false, wide = false }) {
  const ref = useRef(null);
  const titleId = React.useId();
  useEffect(() => {
    const element = ref.current;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      if (element.open) element.close();
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return <dialog ref={ref} className={'bb-admin-gallery-modal bb-gallery-dialog' + (wide ? ' bb-gallery-dialog--wide' : '')}
    aria-labelledby={titleId} onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <header className="bb-admin-gallery-modal-header">
      <h2 id={titleId}>{title}</h2>
      <button type="button" className="bb-admin-gallery-modal-close" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</button>
    </header>
    {children}
  </dialog>;
}

function QueuePreview({ file }) {
  const [src,setSrc] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? <img src={src} alt="" loading="lazy" /> : null;
}

function UploadQueue({ queue, setQueue, existing, busy, onUpload, onPause, onClose, notice }) {
  const [rejected,setRejected] = useState('');
  const pending = queue.filter(row => row.status !== 'done');
  const predictions = pending.map(row => expectedFilename(row.file, row.name));
  const taken = new Set(existing.map(item => item.filename));
  const duplicates = new Set(predictions.filter((name,i) => name && predictions.indexOf(name) !== i));
  const problem = row => {
    const prediction = expectedFilename(row.file,row.name);
    if (!prediction) return 'Enter a valid filename.';
    if (taken.has(prediction)) return 'Filename already exists in the gallery.';
    if (duplicates.has(prediction)) return 'Another queued image has this filename.';
    return '';
  };
  const ready = pending.filter(row => !problem(row));
  const done = queue.filter(row => row.status === 'done').length;
  const add = files => {
    const room = MAX_QUEUE_FILES - queue.length;
    if (files.length > room) setRejected('Only ' + MAX_QUEUE_FILES + ' images can be queued at once. Extra files were not added.');
    else setRejected('');
    setQueue(current => [...current, ...files.slice(0,Math.max(0,MAX_QUEUE_FILES-current.length)).map(file => ({
      id: crypto.randomUUID(), file, name: normalizeGalleryName(file.name), status: 'ready', progress: 0, error: '',
    }))]);
  };
  return <Dialog title="Upload images" onClose={onClose} busy={busy} wide>
    <Dropzone accept={accept} maxSize={MAX_IMAGE_BYTES} multiple disabled={busy || queue.length >= MAX_QUEUE_FILES}
      onDrop={(files, invalid) => {
        if (files.length) add(files);
        if (invalid.length) setRejected(invalid.length + ' file(s) skipped. Use JPG, PNG, WebP, GIF or AVIF, up to 15 MiB each.');
      }}>
      {({getRootProps,getInputProps,isDragActive}) => <div {...getRootProps()} className={'bb-admin-gallery-dropzone bb-gallery-dropzone' + (isDragActive?' bb-admin-gallery-dropzone--active':'')}>
        <input {...getInputProps()} aria-label="Choose gallery images"/>
        <div><strong>Drop images here or browse files</strong><small>Up to {MAX_QUEUE_FILES} per queue · 15 MiB per image</small></div>
      </div>}
    </Dropzone>
    {rejected && <p className="bb-gallery-feedback" role="alert">{rejected}</p>}
    {queue.length > 0 && <>
      <div className="bb-gallery-queue-heading">
        <div><strong>{queue.length} images queued</strong><span>{done} uploaded · {pending.length} remaining</span></div>
        <button type="button" className={button()} disabled={busy || done === 0} onClick={()=>setQueue(rows=>rows.filter(row=>row.status!=='done'))}>Clear uploaded</button>
      </div>
      <progress className="bb-gallery-progress" max={queue.length} value={done} aria-label="Batch upload progress" />
      <div className="bb-gallery-queue">
        {queue.map(row => {
          const issue = row.status === 'done' ? '' : problem(row);
          return <article className="bb-gallery-queue-row" key={row.id}>
            <div className="bb-gallery-queue-thumb"><QueuePreview file={row.file}/></div>
            <div className="bb-gallery-queue-detail">
              <span className="bb-gallery-original" title={row.file.name}>{row.file.name} · {formatBytes(row.file.size)}</span>
              <label>Saved filename
                <input value={row.name} maxLength={80} disabled={busy || row.status==='done'} onChange={e=>setQueue(rows=>rows.map(r=>r.id===row.id?{...r,name:e.target.value,status:'ready',error:'',progress:0}:r))}/>
              </label>
              <small className="bb-gallery-prediction">{row.savedName || expectedFilename(row.file,row.name) || '—'}</small>
              {row.status==='uploading' && <progress className="bb-gallery-progress" max="100" value={row.progress} aria-label={'Uploading '+row.file.name}/>}
              {(issue || row.error) && <small className="bb-gallery-row-error" role="alert">{issue || row.error}</small>}
            </div>
            <div className="bb-gallery-queue-status">
              <span className={'bb-gallery-status bb-gallery-status--'+row.status}>{row.status==='done'?'Uploaded':row.status==='uploading'?(row.progress<100?row.progress+'%':'Saving…'):row.status==='failed'?'Failed':'Ready'}</span>
              <button className="bb-admin-gallery-icon-button" type="button" disabled={busy} onClick={()=>setQueue(rows=>rows.filter(r=>r.id!==row.id))} aria-label={'Remove '+row.file.name+' from upload queue'}>{row.status==='done'?'Dismiss':'Remove'}</button>
            </div>
          </article>;
        })}
      </div>
    </>}
    {notice && <p className="bb-gallery-feedback" role="status">{notice}</p>}
    <footer className="bb-gallery-dialog-footer">
      <button type="button" className={button()} disabled={busy} onClick={onClose}>{pending.length?'Close queue':'Done'}</button>
      {busy ? <button type="button" className={button()} onClick={onPause}>Pause after current image</button> :
        <button type="button" className={button('primary')} disabled={!ready.length} onClick={()=>onUpload(ready)}>{ready.length?'Upload '+ready.length+' image'+(ready.length===1?'':'s'):'Upload images'}</button>}
    </footer>
  </Dialog>;
}

export default function GalleryManager() {
  const [items,setItems] = useState([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [search,setSearch] = useState('');
  const [sort,setSort] = useState('newest');
  const [layout,setLayout] = useState('grid');
  const [selected,setSelected] = useState(new Set());
  const [queue,setQueue] = useState([]);
  const [modal,setModal] = useState(null);
  const [rename,setRename] = useState('');
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [deleteProgress,setDeleteProgress] = useState({done:0,total:0});
  const [deleteFailures,setDeleteFailures] = useState([]);
  const active = useRef(false);
  const pause = useRef(false);
  const mounted = useRef(true);
  const request = useRef(0);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;pause.current=true;request.current++;};},[]);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);setError('');
    try {
      const {data} = await adminApi.get(route('get-gallery-items'));
      if (!mounted.current || id !== request.current) return;
      if (!Array.isArray(data)) throw new Error('Unexpected gallery response');
      setItems(data);
      const valid = new Set(data.map(item=>item.filename));
      setSelected(previous=>new Set([...previous].filter(name=>valid.has(name))));
    } catch(e) {
      if (mounted.current && id===request.current) setError(galleryError(e));
    } finally {
      if (mounted.current && id===request.current) setLoading(false);
    }
  },[]);
  useEffect(()=>{refresh();},[refresh]);

  const filtered = useMemo(()=>{
    const query=search.trim().toLowerCase();
    const result=items.filter(item=>!query || item.filename.toLowerCase().includes(query) || item.title?.toLowerCase().includes(query));
    return result.sort((a,b)=>sort==='name'?a.filename.localeCompare(b.filename):
      sort==='size'?(Number(b.size)||0)-(Number(a.size)||0):
      (Date.parse(b.modifiedAt)||0)-(Date.parse(a.modifiedAt)||0));
  },[items,search,sort]);
  const visibleSelected = filtered.filter(item=>selected.has(item.filename)).length;
  const totalBytes = items.reduce((sum,item)=>sum+(Number(item.size)||0),0);
  const toggle = name => setSelected(previous=>{const next=new Set(previous);next.has(name)?next.delete(name):next.add(name);return next;});
  const selectVisible = () => setSelected(previous=>{
    const next = new Set(previous);
    for (const item of filtered) visibleSelected===filtered.length?next.delete(item.filename):next.add(item.filename);
    return next;
  });
  const open = next => {setNotice('');setDeleteFailures([]);setModal(next);};
  const close = () => {if(!active.current)setModal(null);};
  const begin = () => {
    if(active.current)return false;
    active.current=true;pause.current=false;setBusy(true);setNotice('');return true;
  };
  const end = () => {active.current=false;if(mounted.current)setBusy(false);};
  const updateRow = (id,patch) => {if(mounted.current)setQueue(rows=>rows.map(row=>row.id===id?{...row,...patch}:row));};
  const saveItem = item => {if(mounted.current)setItems(current=>[item,...current.filter(old=>old.filename!==item.filename)]);};
  const removeItem = name => {
    if(!mounted.current)return;
    setItems(current=>current.filter(item=>item.filename!==name));
    setSelected(current=>{const next=new Set(current);next.delete(name);return next;});
  };

  const upload = async rows => {
    if(!begin())return;
    try {
      const result = await runGalleryBatch(rows,{
        shouldPause:()=>pause.current || !mounted.current,
        onStart:row=>updateRow(row.id,{status:'uploading',progress:0,error:''}),
        action: async row=>{
          const body=new FormData();
          body.append('fileName',row.name);
          body.append('image',row.file,row.file.name);
          const {data}=await adminApi.post(route('add-gallery-items'),body,{
            onUploadProgress:event=>{
              if(event.total)updateRow(row.id,{progress:Math.min(100,Math.round(event.loaded/event.total*100))});
            },
          });
          if (!data || typeof data.filename !== 'string') throw new Error('Unexpected gallery response');
          return data;
        },
        onSuccess:(row,item)=>{saveItem(item);updateRow(row.id,{status:'done',progress:100,savedName:item.filename,error:''});},
        onFailure:(row,e)=>updateRow(row.id,{status:'failed',error:galleryError(e),progress:0}),
      });
      if(mounted.current){
        setNotice(result.succeeded+' uploaded · '+result.failed+' failed · '+result.remaining+' not attempted.'+(result.stopped?' Queue paused. Review any errors before continuing.':''));
        if(result.succeeded)toast.success(result.succeeded+' image'+(result.succeeded===1?'':'s')+' uploaded.');
      }
    } finally {end();}
  };
  const renameImage = async event => {
    event.preventDefault();
    if(!normalizeGalleryName(rename) || !begin())return;
    const old=modal.item.filename;
    try {
      const {data}=await adminApi.patch(route('update-gallery-items',old),{fileName:rename});
      removeItem(old);saveItem(data);
      setModal(null);toast.success('Filename updated.');
    } catch(e){setNotice(galleryError(e));} finally{end();}
  };
  const confirmDelete = names => {
    if (!names.length) return;
    open({kind:'delete',names:[...names]});
    setDeleteProgress({done:0,total:names.length});
  };
  const deleteImages = async () => {
    if (!begin()) return;
    const names=[...modal.names];
    const failed=[];
    let processed=0;
    setDeleteFailures([]);setDeleteProgress({done:0,total:names.length});
    try {
      const result=await runGalleryBatch(names,{
        shouldPause:()=>pause.current || !mounted.current,
        action:async name=>{
          try {await adminApi.delete(route('delete-gallery-items',name));}
          catch(e){if(e.response?.status!==404)throw e;} // absent already: desired result
        },
        onSuccess:name=>{removeItem(name);if(mounted.current)setDeleteProgress({done:++processed,total:names.length});},
        onFailure:(name,e)=>{failed.push({name,error:galleryError(e)});if(mounted.current)setDeleteProgress({done:++processed,total:names.length});},
      });
      if(!mounted.current)return;
      const remaining=[...failed.map(row=>row.name),...names.slice(result.attempted)];
      if(!remaining.length){setModal(null);toast.success(result.succeeded+' image'+(result.succeeded===1?'':'s')+' removed.');}
      else {
        setDeleteFailures(failed);setNotice(result.succeeded+' removed · '+result.failed+' failed · '+result.remaining+' not attempted.'+(result.stopped?' Deletion paused.':''));
        setModal({kind:'delete',names:remaining});
      }
    } finally{end();}
  };
  const editSaved = updated => {
    if(modal?.item)removeItem(modal.item.filename);
    saveItem(updated);setModal(null);toast.success('Edited image saved.');
  };
  const openRename = item=>{setRename(stem(item.filename));open({kind:'rename',item});};
  const renameTarget = modal?.kind==='rename' ? normalizeGalleryName(rename)+'.'+modal.item.filename.split('.').pop().toLowerCase() : '';
  const renameCollision = modal?.kind==='rename' && items.some(item=>item.filename!==modal.item.filename && item.filename===renameTarget);

  return <main className="bb-admin-gallery bb-gallery-crud">
    <ToastContainer position="bottom-right" theme="colored" />
    <section className="bb-admin-gallery-hero bb-gallery-hero">
      <div><h1>Gallery Manager</h1><p>Manage the images displayed in your public gallery.</p></div>
      <button className={button('primary')} type="button" disabled={busy} onClick={()=>open({kind:'upload'})}>＋ Upload images {queue.some(row=>row.status!=='done')&&<span>({queue.filter(row=>row.status!=='done').length})</span>}</button>
    </section>
    <section className="bb-admin-gallery-workspace bb-gallery-workspace">
      <header className="bb-gallery-toolbar">
        <div><h2>Gallery files</h2><p>{items.length} images · {formatBytes(totalBytes)}</p></div>
        <div className="bb-gallery-tools">
          <label className="bb-admin-gallery-search"><span className="bb-admin-gallery-sr-only">Search gallery files</span><span aria-hidden="true">⌕</span><input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search filenames" /></label>
          <label className="bb-gallery-sort"><span className="bb-admin-gallery-sr-only">Sort images</span><select value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="name">Filename A–Z</option><option value="size">Largest first</option></select></label>
          <div className="bb-gallery-layout" aria-label="Gallery layout"><button aria-pressed={layout==='grid'} onClick={()=>setLayout('grid')}>Grid</button><button aria-pressed={layout==='list'} onClick={()=>setLayout('list')}>List</button></div>
          <button className={button()} disabled={busy||loading} type="button" onClick={refresh}>Refresh</button>
        </div>
      </header>
      <div className="bb-gallery-selection-bar">
        <label><input type="checkbox" checked={filtered.length>0&&visibleSelected===filtered.length}
          ref={el=>{if(el)el.indeterminate=visibleSelected>0&&visibleSelected<filtered.length;}} disabled={!filtered.length||loading||busy} onChange={selectVisible} />Select {search?'matching':'all'} images</label>
        <span>{selected.size} selected{selected.size>visibleSelected?' ('+(selected.size-visibleSelected)+' outside filter)':''}</span>
        <div>
          <button className={button()} type="button" disabled={!selected.size||busy} onClick={()=>setSelected(new Set())}>Clear selection</button>
          <button className={button('danger')} type="button" disabled={!selected.size||busy||loading} onClick={()=>confirmDelete([...selected])}>Delete selected{selected.size?' ('+selected.size+')':''}</button>
        </div>
      </div>
      {loading && <div className="bb-admin-gallery-state" role="status"><span className="bb-admin-gallery-spinner"/><h3>Loading gallery</h3></div>}
      {error && <div className="bb-admin-gallery-state bb-admin-gallery-state--error" role="alert"><h3>Unable to refresh gallery</h3><p>{error}</p><button className={button()} onClick={refresh}>Try again</button></div>}
      {!loading&&!error&&!filtered.length&&<div className="bb-admin-gallery-state"><h3>{search?'No matching files':'No gallery images yet'}</h3>{!search&&<button className={button('primary')} onClick={()=>open({kind:'upload'})}>Upload images</button>}</div>}
      {!loading&&!error&&filtered.length>0&&<div className={'bb-admin-gallery-grid bb-gallery-grid'+(layout==='list'?' bb-gallery-list':'')}>
        {filtered.map(item=><article key={item.filename} className={'bb-admin-gallery-card bb-gallery-card'+(selected.has(item.filename)?' bb-gallery-card--selected':'')}>
          <label className="bb-gallery-card-check"><input type="checkbox" checked={selected.has(item.filename)} onChange={()=>toggle(item.filename)} disabled={busy} aria-label={'Select '+item.filename}/></label>
          <button type="button" className="bb-admin-gallery-card-preview" aria-label={'Preview '+item.filename} onClick={()=>open({kind:'view',item})}><img src={imageUrl(item)} loading="lazy" alt={item.title||item.filename}/><span>Preview</span></button>
          <div className="bb-admin-gallery-card-body">
            <h3 title={item.filename}>{item.filename}</h3>
            <div className="bb-admin-gallery-card-meta"><span>{formatBytes(item.size)}</span><span>{formatDate(item.modifiedAt)}</span></div>
            <div className="bb-admin-gallery-card-actions">
              <button className="bb-admin-gallery-icon-button" onClick={()=>open({kind:'editor',item})}>Edit photo</button>
              <button className="bb-admin-gallery-icon-button" onClick={()=>openRename(item)}>Rename</button>
              <button className="bb-admin-gallery-icon-button bb-admin-gallery-icon-button--danger" onClick={()=>confirmDelete([item.filename])}>Delete</button>
            </div>
          </div>
        </article>)}
      </div>}
    </section>
    {modal?.kind==='upload'&&<UploadQueue queue={queue} setQueue={setQueue} existing={items} busy={busy} onUpload={upload} onPause={()=>{pause.current=true;setNotice('Pausing after the current image…');}} onClose={close} notice={notice}/>}
    {modal?.kind==='view'&&<Dialog key="preview" title={modal.item.filename} onClose={close} wide>
      <div className="bb-admin-gallery-preview"><img src={imageUrl(modal.item)} alt={modal.item.title||modal.item.filename}/></div>
      <div className="bb-gallery-preview-meta"><span>{formatBytes(modal.item.size)}</span><span>{formatDate(modal.item.modifiedAt)}</span></div>
      <footer className="bb-gallery-dialog-footer"><button className={button()} onClick={()=>openRename(modal.item)}>Rename</button><button className={button()} onClick={()=>open({kind:'editor',item:modal.item})}>Edit photo</button><button className={button('danger')} onClick={()=>confirmDelete([modal.item.filename])}>Delete</button></footer>
    </Dialog>}
    {modal?.kind==='rename'&&<Dialog key="rename" title="Rename image" onClose={close} busy={busy}>
      <form className="bb-admin-gallery-form" onSubmit={renameImage}>
        <label className="bb-admin-gallery-field"><span>New filename</span><input value={rename} onChange={e=>{setRename(e.target.value);setNotice('');}} required autoFocus maxLength={80} disabled={busy}/><small>Saved as: {renameTarget}</small></label>
        {(notice||renameCollision)&&<p role="alert" className="bb-gallery-feedback">{notice||'This filename already exists.'}</p>}
        <footer className="bb-gallery-dialog-footer"><button className={button()} type="button" disabled={busy} onClick={close}>Cancel</button><button className={button('primary')} disabled={busy||!normalizeGalleryName(rename)||renameCollision}>{busy?'Saving…':'Save filename'}</button></footer>
      </form>
    </Dialog>}
    {modal?.kind==='delete'&&<Dialog key="delete" title={'Delete '+modal.names.length+' image'+(modal.names.length===1?'':'s')+'?'} onClose={close} busy={busy}>
      <p>These images will be permanently removed from R2 and the public gallery. This cannot be undone.</p>
      <ul className="bb-gallery-delete-list">{modal.names.map(name=><li key={name}>{name}{deleteFailures.find(row=>row.name===name)&&<small className="bb-gallery-row-error">{deleteFailures.find(row=>row.name===name).error}</small>}</li>)}</ul>
      {busy&&<><progress className="bb-gallery-progress" max={deleteProgress.total} value={deleteProgress.done}/><p role="status">{deleteProgress.done} / {deleteProgress.total} processed</p></>}
      {notice&&<p className="bb-gallery-feedback" role="status">{notice}</p>}
      <footer className="bb-gallery-dialog-footer"><button className={button()} disabled={busy} onClick={close}>Cancel</button>{busy?<button className={button()} onClick={()=>{pause.current=true;setNotice('Pausing after the current deletion…');}}>Pause</button>:<button className={button('danger')} onClick={deleteImages}>{deleteFailures.length?'Retry remaining':'Delete permanently'}</button>}</footer>
    </Dialog>}
    {modal?.kind==='editor'&&<PhotoEditor item={modal.item} endpoint={endpoint} imageUrl={imageUrl(modal.item)} onClose={close} onSaved={editSaved}/>}
  </main>;
}
