'use strict';
// A reference page has no app preload, stored login, file access or bridge back to 5E.
function isPage(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password;
  } catch { return false; }
}
const readVisible = `(() => {
  const sel = getSelection();
  const privateField = e => e?.closest('input, textarea, select, [contenteditable], [role=textbox]');
  if (privateField(document.activeElement)) return {text:''};
  if (sel && !sel.isCollapsed) return {selection:true,text:sel.toString().slice(0,6000)};
  const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const lines = [];
  let size = 0;
  for (let n, i=0; i<20000 && size<6000 && (n=nodes.nextNode()); i++) {
    const el=n.parentElement, text=n.nodeValue.trim();
    if (!text || privateField(el) || el.closest('script,style,noscript,[hidden], [aria-hidden="true"]')) continue;
    const range=document.createRange(); range.selectNodeContents(n);
    const r=range.getBoundingClientRect();
    if (r.bottom<=0 || r.top>=innerHeight || r.right<=0 || r.left>=innerWidth || !r.height ||
        getComputedStyle(el).visibility!=='visible') continue;
    lines.push(text);size+=text.length;
  }
  return {text:lines.join(' ').slice(0,6000)};
})()`;

function registerHarnessBrowser({handle, getWindow, WebContentsView, session}) {
  let owner, view;
  function close() {
    if(!view)return;
    const old=view;view=null;
    if(!owner.isDestroyed())owner.contentView.removeChildView(old);
    if(!old.webContents.isDestroyed())old.webContents.close({waitForBeforeUnload:false});
  }
  function create(win) {
    const isolated=session.fromPartition('reference-'+require('node:crypto').randomUUID(),{cache:false});
    isolated.setPermissionRequestHandler((_wc,_permission,done)=>done(false));
    isolated.setPermissionCheckHandler(()=>false);
    isolated.on('will-download',event=>event.preventDefault());
    isolated.webRequest.onBeforeRequest((details,done)=>done({cancel:!isPage(details.url)&&!/^data:|^blob:https:/.test(details.url)}));
    view=new WebContentsView({webPreferences:{session:isolated,contextIsolation:true,sandbox:true,
      nodeIntegration:false,webSecurity:true,disableDialogs:true,webviewTag:false}});
    const wc=view.webContents;
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    for(const event of ['will-navigate','will-redirect'])wc.on(event,(e,url)=>{if(!isPage(url))e.preventDefault();});
    wc.on('will-prevent-unload',event=>event.preventDefault());
    view.setVisible(false);
    win.contentView.addChildView(view);
    if(owner!==win){
      owner=win;
      win.once('closed',()=>{if(owner===win)close();});
      win.webContents.on('did-start-navigation',(_event,_url,inPlace,main)=>{if(main&&!inPlace&&owner===win)close();});
      win.webContents.on('render-process-gone',()=>{if(owner===win)close();});
    }
  }
  handle('harness:reference',async(event,{op,url,rect}={})=>{
    const win=getWindow();
    if(!win||win.isDestroyed()||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame)
      throw Error('출제 창에서만 사용할 수 있습니다.');
    if(op==='close')return close();
    if(op==='open'){
      if(!isPage(url))throw Error('HTTPS 주소를 확인하세요.');
      if(!view)create(win);
    }
    if(!view)return null;
    const wc=view.webContents;
    if(op==='hide'){view.setVisible(false);return;}
    if(op==='bounds'){
      const scale=win.webContents.getZoomFactor(),size=win.getContentBounds();
      const [x,y,w,h]=['x','y','width','height'].map(k=>Math.round(rect?.[k]*scale));
      const width=Math.min(w,size.width-x),height=Math.min(h,size.height-y);
      if(!(x>=0&&y>=0&&width>=100&&height>=50)){view.setVisible(false);return;}
      view.setBounds({x,y,width,height});view.setVisible(true);return;
    }
    const run=code=>wc.executeJavaScriptInIsolatedWorld(1001,[{code}]);
    const history=wc.navigationHistory;
    switch(op){
      case 'open': await wc.loadURL(url);break;
      case 'back': if(history.canGoBack())history.goBack();break;
      case 'forward': if(history.canGoForward())history.goForward();break;
      case 'reload': wc.reload();break;
      case 'up': await run('window.scrollBy(0,-innerHeight*.75)');break;
      case 'down': await run('window.scrollBy(0,innerHeight*.75)');break;
      case 'read':
        if(wc.isLoadingMainFrame()||!isPage(wc.getURL()))throw Error('페이지 로딩을 확인하세요.');
        return run(readVisible);
      case 'status': break;
      default: throw Error('지원하지 않는 동작입니다.');
    }
    return {url:wc.getURL(),title:wc.getTitle().slice(0,100),loading:wc.isLoadingMainFrame(),
      back:history.canGoBack(),forward:history.canGoForward()};
  });
}
module.exports={registerHarnessBrowser,isPage};
