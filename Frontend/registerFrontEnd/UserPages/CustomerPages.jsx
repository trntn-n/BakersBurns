import React, { useEffect, useState } from 'react';
import { Link, NavLink, useParams } from 'react-router-dom';
import { userApi } from '../config/axios';
import { useAuth } from '../Pages/Context/AuthContext';
import './CustomerPages.css';
const DesignModel = React.lazy(() => import('./DesignModel'));
const modelNames = {'Cutting board':'cutting-board','Hat (men)':'hat-men','Hat (women)':'hat-womens','Coaster':'coaster','Wall hanging':'wall-hanging'};

export const accountLinks = [
  ['/account', 'Overview'], ['/account/orders', 'Orders'], ['/account/events', 'Reservations'],
  ['/account/messages', 'Messages'], ['/account/create', 'Custom creations'], ['/account/settings', 'Settings'],
];
const money = value => Number.isFinite(Number(value)) ? Number(value).toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : '—';
const errorText = error => error.response?.data?.message || 'Something went wrong. Please try again.';
function useData(path, key) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, data: null, error: '' });
    userApi.get(path, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setState({ loading: false, data: key ? data[key] : data, error: '' });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ loading: false, data: null, error: errorText(error) });
    });
    return () => controller.abort();
  }, [path, key, version]);
  return { ...state, reload: () => setVersion(v => v+1) };
}
function Frame({ title, children }) {
  return <main className="bb-customer"><nav aria-label="Your account" className="bb-customer-tabs">
    {accountLinks.map(([path,label]) => <NavLink key={path} end={path==='/account'} to={path}>{label}</NavLink>)}
  </nav><h1>{title}</h1>{children}</main>;
}
function Result({ state, empty, children }) {
  if (state.loading) return <p role="status">Loading…</p>;
  if (state.error) return <div role="alert"><p>{state.error}</p><button onClick={state.reload}>Try again</button></div>;
  if (!state.data || (Array.isArray(state.data) && !state.data.length)) return <p>{empty}</p>;
  return children(state.data);
}
const tracking = (carrier, number) => {
  if (!number) return null;
  const n = encodeURIComponent(number);
  switch (carrier?.toLowerCase()) {
    case 'ups': return 'https://www.ups.com/track?tracknum='+n;
    case 'fedex': return 'https://www.fedex.com/apps/fedextrack/?tracknumbers='+n;
    case 'usps': return 'https://tools.usps.com/go/TrackConfirmAction?tLabels='+n;
    case 'dhl': return 'https://www.dhl.com/en/express/tracking.html?AWB='+n;
    default: return null;
  }
};
export function Orders() {
  const { orderId } = useParams();
  const state = useData(orderId ? '/user-orders/get-order-details/'+encodeURIComponent(orderId) : '/user-orders/get-orders', orderId ? 'order' : 'orders');
  return <Frame title={orderId ? 'Order #'+orderId : 'Your orders'}>
    {orderId && <Link to="/account/orders">← All orders</Link>}
    <Result state={state} empty="No orders yet.">{data => orderId ?
      <section className="bb-customer-panel">
        <h2>{data.status}</h2><p>Total: {money(data.total)}</p>
        {data.shippingAddress && <p>Ship to: {[data.shippingAddress.line1,data.shippingAddress.line2,data.shippingAddress.city,data.shippingAddress.state,data.shippingAddress.postal_code].filter(Boolean).join(', ')}</p>}
        {data.trackingNumber && <p>Tracking: {data.trackingNumber} {tracking(data.carrier,data.trackingNumber) && <a href={tracking(data.carrier,data.trackingNumber)} target="_blank" rel="noreferrer">Track shipment</a>}</p>}
        <ul className="bb-customer-list">{(data.items || []).map((item,i) => <li key={item.productId || i}>{item.productImage && <img src={item.productImage} alt="" />}<span>{item.productName} × {item.quantity}</span><strong>{money(item.price)}</strong></li>)}</ul>
      </section> :
      <div className="bb-customer-grid">{data.map(order => <Link className="bb-customer-panel bb-customer-order" key={order.id} to={'/account/orders/'+order.id}><h2>Order #{order.id}</h2><p>{order.status}</p><strong>{money(order.total)}</strong><span>View details →</span></Link>)}</div>
    }</Result>
  </Frame>;
}
export function Reservations() {
  const state = useData('/customer-account/reservations','reservations');
  return <Frame title="Your reservations"><Result state={state} empty="No reservations linked to your account yet.">{rows => <div className="bb-customer-grid">{rows.map(row => <article key={row.id} className="bb-customer-panel"><h2>{row.name}</h2><p>{row.occurrenceDate || 'Date unavailable'}</p><p>{row.quantity} ticket(s) · {row.status}</p><strong>{money(row.total)}</strong></article>)}</div>}</Result><Link to="/events">Browse events →</Link></Frame>;
}
export function Settings() {
  const state = useData('/customer-account/profile','user');
  return <Frame title="Account settings"><Result state={state} empty="Profile unavailable.">{data => <SettingsForm initial={data} />}</Result></Frame>;
}
function SettingsForm({ initial }) {
  const [profile, setProfile] = useState({ phoneNumber: initial.phoneNumber || '', isOptedInForPromotions: !!initial.isOptedInForPromotions, isOptedInForEmailUpdates: !!initial.isOptedInForEmailUpdates });
  const [password, setPassword] = useState({ currentPassword: '', newPassword: '' });
  const [notice, setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const save = async (event, kind) => {
    event.preventDefault(); setBusy(true); setNotice('');
    try {
      if (kind==='profile') await userApi.put('/customer-account/preferences',profile);
      else { await userApi.post('/customer-account/password',password); setPassword({currentPassword:'',newPassword:''}); }
      setNotice('Changes saved.');
    } catch(error) { setNotice(errorText(error)); } finally { setBusy(false); }
  };
  return <div className="bb-customer-grid">
    <form className="bb-customer-panel" onSubmit={e=>save(e,'profile')}><h2>Profile and preferences</h2><p>{initial.username}<br/>{initial.email}</p>
      <label>Phone number<input type="tel" value={profile.phoneNumber} maxLength={40} onChange={e=>setProfile({...profile,phoneNumber:e.target.value})}/></label>
      <label className="bb-customer-check"><input type="checkbox" checked={profile.isOptedInForPromotions} onChange={e=>setProfile({...profile,isOptedInForPromotions:e.target.checked})}/> Promotions</label>
      <label className="bb-customer-check"><input type="checkbox" checked={profile.isOptedInForEmailUpdates} onChange={e=>setProfile({...profile,isOptedInForEmailUpdates:e.target.checked})}/> Email updates</label>
      <button disabled={busy}>Save preferences</button>
    </form>
    <form className="bb-customer-panel" onSubmit={e=>save(e,'password')}><h2>Change password</h2>
      <label>Current password<input required type="password" autoComplete="current-password" value={password.currentPassword} onChange={e=>setPassword({...password,currentPassword:e.target.value})}/></label>
      <label>New password<input required minLength={12} maxLength={72} type="password" autoComplete="new-password" value={password.newPassword} onChange={e=>setPassword({...password,newPassword:e.target.value})}/></label>
      <button disabled={busy}>Update password</button><Link to="/forgotpassword">Reset forgotten password</Link>
    </form>
    <section className="bb-customer-panel"><h2>Account changes</h2><p>Contact BakersBurns to request an email change or account deletion. These requests require identity verification.</p><Link to="/contact">Contact support</Link></section>
    {notice && <p role="status">{notice}</p>}
  </div>;
}
export function Messages() {
  const {user} = useAuth();
  const [thread,setThread] = useState(null);
  const [messages,setMessages] = useState([]);
  const [draft,setDraft] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  useEffect(()=>{
    const controller = new AbortController();
    const read = async ()=>{
      try {
        let id;
        try { id = (await userApi.get('/user-message-routes/get-thread',{signal:controller.signal})).data.threadId; }
        catch(e) { if(e.response?.status!==404) throw e; }
        if (!id || controller.signal.aborted) return;
        const {data}=await userApi.get('/user-message-routes/fetch-messages-by-thread',{params:{threadId:id},signal:controller.signal});
        if(!controller.signal.aborted){setThread(id);setMessages(data.messages || []);}
      } catch(e){if(!controller.signal.aborted)setError(errorText(e));}
      finally{if(!controller.signal.aborted)setLoading(false);}
    };
    read(); return ()=>controller.abort();
  },[]);
  const send = async e => {
    e.preventDefault(); if(!draft.trim() || busy) return;
    setBusy(true);setError('');
    try {
      const {data}=await userApi.post('/user-message-routes/send-message',{threadId:thread,messageBody:draft.trim()});
      setThread(data.threadId);setDraft('');
      const next=await userApi.get('/user-message-routes/fetch-messages-by-thread',{params:{threadId:data.threadId}});
      setMessages(next.data.messages || []);
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  };
  return <Frame title="Messages"><section className="bb-customer-panel">
    {loading ? <p>Loading messages…</p> : messages.length ? <div className="bb-customer-messages">{messages.filter(m=>m.messageBody).map(m=><article key={m.id} className={m.senderUsername===user.username?'mine':''}><strong>{m.senderUsername===user.username?'You':'BakersBurns'}</strong><p>{m.messageBody}</p><small>{new Date(m.createdAt).toLocaleString()}</small></article>)}</div> : <p>Start a conversation with BakersBurns.</p>}
    {error && <p role="alert">{error}</p>}
    <form onSubmit={send}><label>Message<textarea required maxLength={10000} value={draft} onChange={e=>setDraft(e.target.value)}/></label><button disabled={loading||busy||!draft.trim()}>Send message</button></form>
  </section></Frame>;
}
export function Create() {
  const [product,setProduct] = useState('Cutting board');
  const [image,setImage] = useState('');
  const [canvas,setCanvas] = useState('');
  const [scale,setScale] = useState(65);
  const [x,setX] = useState(50);
  const [y,setY] = useState(50);
  const [error,setError] = useState('');
  useEffect(()=>()=>{if(image)URL.revokeObjectURL(image);},[image]);
  useEffect(()=>()=>{if(canvas)URL.revokeObjectURL(canvas);},[canvas]);
  return <Frame title="Custom creations"><div className="bb-customer-grid">
    <section className="bb-customer-panel"><h2>Design preview</h2><label>Product<select value={product} onChange={e=>setProduct(e.target.value)}>{['Cutting board','Hat (men)','Hat (women)','Coaster','Wall hanging','Custom canvas'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Upload artwork<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>20*1024*1024){setError('Choose a PNG, JPEG or WebP under 20 MB.');return;}setImage(URL.createObjectURL(file));setError('');}}/></label>
      {product==='Custom canvas' && <label>Canvas photograph<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f&&['image/png','image/jpeg','image/webp'].includes(f.type)&&f.size<=20*1024*1024){setCanvas(URL.createObjectURL(f));setError('');}else if(f)setError('Choose a PNG, JPEG or WebP under 20 MB.');}}/></label>}
      {error&&<p role="alert">{error}</p>}
      {[[scale,setScale,'Size'],[x,setX,'Horizontal position'],[y,setY,'Vertical position']].map(([v,set,label])=><label key={label}>{label}<input type="range" min={label==='Size'?10:0} max="100" value={v} onChange={e=>set(Number(e.target.value))}/></label>)}
      <button onClick={()=>{setScale(65);setX(50);setY(50);}}>Reset preview</button>
    </section>
    <section className="bb-customer-panel"><h2>{product}</h2><div className="bb-customer-preview" style={product==='Custom canvas'&&canvas?{backgroundImage:"url("+canvas+")",backgroundSize:"contain",backgroundRepeat:"no-repeat",backgroundPosition:"center"}:{}}>{image&&<img src={image} alt="Your artwork preview" style={{width:scale+'%',left:x+'%',top:y+'%'}}/>}</div><>{modelNames[product] && <React.Suspense fallback={<p>Loading product model…</p>}><DesignModel modelName={modelNames[product]} image={image} scale={scale} x={x} y={y}/></React.Suspense>}</><p>Concept preview only. Custom orders are not yet available for online payment.</p><Link to="/account/messages">Discuss a custom order</Link></section>
  </div></Frame>;
}
