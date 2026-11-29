'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const sectionAnchor=(page,index)=>'section-'+(page.id||index);
  const printMode = new URLSearchParams(location.search).get('view') === 'print';
  const leaves = [], chapterStarts = [], paragraphHotspots = new WeakMap();
  let data, current = 0, turning = false, swipeStart = null, resizeTimer;
  const mediaDialog = $('media-dialog');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const node = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  function safeUrl(raw) {
    if(typeof raw!=='string'||!raw.trim())return '';
    try { const u = new URL(raw, location.href); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; }
    catch { return ''; }
  }
  function youtube(raw) {
    if (!raw) return null;
    let id = String(raw).trim();
    if (!/^[\w-]{11}$/.test(id)) {
      try {
        const u = new URL(id);
        if (u.hostname === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
        else if (['youtube.com','www.youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(u.hostname)) {
          id = u.searchParams.get('v') || u.pathname.match(/\/(?:embed|shorts|live)\/([\w-]+)/)?.[1];
        } else return null;
      } catch { return null; }
    }
    return /^[\w-]{11}$/.test(id || '') ? {embed:'https://www.youtube-nocookie.com/embed/'+id, url:'https://www.youtube.com/watch?v='+id} : null;
  }
  function imageUrl(raw) {
    const url = safeUrl(raw);
    if (!url) return '';
    const u = new URL(url);
    if (u.hostname === 'drive.google.com') {
      const id = u.searchParams.get('id') || u.pathname.match(/\/d\/([\w-]+)/)?.[1];
      if (id) return 'https://drive.google.com/thumbnail?id='+encodeURIComponent(id)+'&sz=w1600';
    }
    return url;
  }
  function isNotebook(url) { try{return ['notebook.google.com','notebooklm.google.com','notebooklm.link.google'].includes(new URL(url).hostname);}catch{return false;} }
  function mediaList(page) {
    const links = [], video = youtube(page.videoId);
    if (video) links.push({kind:'video', label:'Δες το βίντεο', icon:'▷', ...video});
    const directVideo = safeUrl(page.videoUrl);
    if (directVideo) links.push({kind:/\.(mp4|webm|ogg)(?:[?#]|$)/i.test(directVideo)?'video_file':'link',label:'Δες το βίντεο',icon:'▷',url:directVideo});
    const slides = safeUrl(page.slidesUrl);
    if (slides) {
      const u = new URL(slides);
      const supported = u.hostname === 'docs.google.com' && /^\/presentation\//.test(u.pathname);
      const native = supported && u.pathname.match(/^\/presentation\/d\/([\w-]+)(?:\/(?:edit|view|preview))?\/?$/);
      const embed = native ? 'https://docs.google.com/presentation/d/'+native[1]+'/preview' : slides;
      links.push({kind:supported?'slides':'link',label:'Άνοιξε την παρουσίαση',icon:'▤',url:slides,embed:supported?embed:undefined});
    }
    const audio = safeUrl(page.audioUrl);
    if (audio) links.push({kind:isNotebook(audio)?'link':'audio',label:isNotebook(audio)?'Άκουσε στο NotebookLM':'Άκουσε την ηχογράφηση',icon:'♫',url:audio});
    for (const [field,label,icon] of [['webUrl','Επισκέψου τον ιστότοπο','↗'],['driveUrl','Άνοιξε το αρχείο Drive','↗'],['linkUrl',page.linkName||'Εξερεύνησε τον σύνδεσμο','↗']]) {
      const url = safeUrl(page[field]); if (url) links.push({kind:'link',label,icon,url});
    }
    for (const media of page.extraMedia || []) {
      const field={youtube:'videoId',video:'videoUrl',audio:'audioUrl',slides:'slidesUrl',website:'webUrl',drive:'driveUrl',document:'driveUrl'}[media.type];
      if (field) for (const item of mediaList({[field]:media.url})) links.push({...item,label:media.title||item.label});
    }
    return links;
  }
  function mediaActions(page, forPrint = false, placement = 'body') {
    const actions = node('div','media-actions');
    for (const media of mediaList(page)) {
      const position=page.mediaPlacement?.[media.url];
      if((position?.placement||'body')!==placement)continue;
      if(position?.title)media.label=position.title;
      const el = node(forPrint || media.kind === 'link' ? 'a' : 'button','media-action');
      el.append(node('span','media-icon',media.icon),node('span','',media.label));
      if (el.tagName === 'A') { el.href = media.url; el.target='_blank'; el.rel='noopener noreferrer'; }
      else { el.type='button'; el.addEventListener('click',() => openMedia(media)); }
      actions.append(el);
    }
    return actions;
  }
  function openMedia(media) {
    $('media-title').textContent = media.label;
    $('media-body').replaceChildren();
    $('media-external').href = media.url;
    $('media-external').hidden = !media.url;
    let el;
    if (media.kind === 'video' || media.kind === 'slides') {
      el = node('iframe'); el.src=media.embed; el.title=media.label;
      el.allow='fullscreen; encrypted-media; picture-in-picture'; el.allowFullscreen=true;
      el.referrerPolicy='strict-origin-when-cross-origin';
    } else if (media.kind === 'video_file') { el=node('video'); el.src=media.url; el.controls=true; }
    else if (media.kind === 'audio') { el=node('audio'); el.src=media.url; el.controls=true; }
    else if (media.kind === 'image') { el=node('img'); el.src=media.src; el.alt=media.label; }
    else { el=node('p','',media.text); }
    $('media-body').append(el); mediaDialog.showModal();
  }
  mediaDialog.addEventListener('close',() => {
    $('media-body').querySelectorAll('audio,video').forEach(el=>el.pause());
    // Removing the iframe ends playback, including when the dialog closes with Escape.
    $('media-body').replaceChildren();
  });
  $('close-media').addEventListener('click',()=>mediaDialog.close());
  $('close-toc').addEventListener('click',()=>$('toc-dialog').close());
  for (const dialog of [mediaDialog,$('toc-dialog')]) dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
  function cleanText(text) { return String(text||'').replace(/\u00ad/g,'').trim(); }
  function textBlocks(page, placement = 'body') {
    const blocks = []; let text='', hotspots=[];
    const flush = () => { if(text)blocks.push({kind:'p',text,hotspots}); text='';hotspots=[]; };
    for (const item of page.content || []) {
      if((item.placement||'body')!==placement)continue;
      if(item.kind==='table'){flush();blocks.push({kind:'table',table:item.table});continue;}
      if(item.paragraphBoundary){flush();blocks.push({kind:item.kind==='heading'?'h3':'p',text:item.text,hotspots:item.hotspots||[]});continue;}
      if (typeof item==='string' || item.text) {
        const raw = typeof item==='string'?item:item.text;
        const previousHasHyphen = /\u00ad$/.test(text);
        // PDF-extracted line endings with a soft hyphen are joined without a space.
        const line=String(raw).trim();
        text += (text && !previousHasHyphen?' ':'') + line;
        if (typeof item==='object')hotspots.push(...(item.hotspots||[]));
        if (text.length>450 && /[.!?;»]$/.test(line))flush();
      } else if (item.quote || item.source) {
        flush(); blocks.push({kind:item.quote?'blockquote':'source',text:item.quote||item.source,hotspots:[]});
      }
    }
    flush(); return blocks.map(b=>({...b,text:cleanText(b.text)}));
  }
  function richParagraph(block, forPrint=false) {
    if(block.kind==='table')return printTable(block.table);
    const el=node(block.kind==='h3'?'h3':block.kind==='blockquote'?'blockquote':'p',block.kind==='source'?'source-note':'body-text');
    const terms=[...new Map((block.hotspots||[]).filter(h=>h.term).map(h=>[h.term,h])).values()];
    if (!terms.length || forPrint)el.textContent=block.text;
    else {
      const escaped=terms.map(h=>h.term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
      const regex=new RegExp(escaped.join('|'),'gi');let last=0;
      for(const match of block.text.matchAll(regex)){
        el.append(document.createTextNode(block.text.slice(last,match.index)));
        const info=terms.find(h=>h.term.toLocaleLowerCase('el')===match[0].toLocaleLowerCase('el'));
        const term=node('button','term',match[0]);term.type='button';term.title=info.tooltip;term.dataset.tooltip=info.tooltip||'';
        term.addEventListener('click',()=>openMedia({kind:'definition',label:info.term,text:info.tooltip}));
        el.append(term);last=match.index+match[0].length;
      }
      el.append(document.createTextNode(block.text.slice(last)));
    }
    paragraphHotspots.set(el,block.hotspots||[]);return el;
  }
  function notes(page) {
    const items=new Map();for(const item of page.content||[])for(const h of item.hotspots||[])if(h.term&&h.tooltip)items.set(h.term,h.tooltip);
    if(!items.size)return null;const box=node('aside','footnotes');box.append(node('p','source-note','Μικρό γλωσσάρι'));
    for(const [term,meaning] of items)box.append(node('p','',term+' — '+meaning));return box;
  }
  function images(page) {
    if(page.localImages?.length)return page.localImages.map(a=>({...a,src:a.retained===false?imageUrl(a.src):a.src}));
    return (page.images?.length?page.images:(page.image?[page.image]:[])).filter(Boolean).map(url=>({src:imageUrl(url),original:url}));
  }
  function figure(page,index,forPrint=false) {
    const asset=images(page)[index],fig=node('figure',index?'hero-image gallery-image':'hero-image');
    const img=node('img');img.src=asset.src;img.alt=asset.caption||page.imageCaption||`${page.displayTitle||page.title} · εικόνα ${index+1}`;
    const cap=node('figcaption','',asset.caption || page.imageCaption || `${page.sourceTitle||''} · σ. ${page.sourcePage??page.number}${images(page).length>1?' · εικόνα '+(index+1):''}`);
    img.addEventListener('error',()=>{
      const fallback=node('div','image-unavailable','Η εικόνα δεν είναι διαθέσιμη εδώ. ');
      const link=node('a','','Άνοιγμα αρχικού αρχείου ↗');link.href=safeUrl(asset.original);link.target='_blank';link.rel='noopener noreferrer';fallback.append(link);img.replaceWith(fallback);
    },{once:true});
    if(!forPrint){img.style.cursor='zoom-in';img.tabIndex=0;const show=()=>openMedia({kind:'image',label:img.alt,src:asset.src,url:safeUrl(asset.original)});img.addEventListener('click',show);img.addEventListener('keydown',e=>{if(e.key==='Enter')show();});}
    const retained=asset.retained?sourceFileUrl(asset.src,forPrint):'';
    if(!forPrint&&retained){cap.append(' · ');const full=node('a','','Πλήρης εικόνα ↗');full.href=retained;full.target='_blank';full.rel='noopener noreferrer';cap.append(full);}
    if(forPrint&&(retained||safeUrl(asset.original))){const link=node('a');link.href=retained||safeUrl(asset.original);link.append(img);fig.append(link,cap);}else fig.append(img,cap);return fig;
  }
  function portraitLayout(page,blocks,forPrint=false) {
    const count=Math.min(blocks.length,Math.max(0,page.portraitIntroCount??2));
    const box=node('div','portrait-layout'),story=node('div','portrait-story');
    box.append(figure(page,0,forPrint));
    blocks.slice(0,count).forEach(block=>story.append(richParagraph(block,forPrint)));
    box.append(story);return {box,count};
  }
  function references(page) {
    const entries=(page.references||[]).filter(ref=>safeUrl(ref.url));if(!entries.length)return null;
    const box=node('p','source-note portrait-references','Πηγές κειμένου: ');
    entries.forEach((ref,i)=>{if(i)box.append(' · ');const link=node('a','',ref.label||ref.url);link.href=safeUrl(ref.url);link.target='_blank';link.rel='noopener noreferrer';box.append(link);});return box;
  }
  function sourceFileUrl(raw,forPrint=false) {
    if(!raw)return '';
    if(!forPrint||/^https?:/.test(raw))return safeUrl(raw);
    try{return data.publicUrl?safeUrl(new URL(raw,data.publicUrl).href):'';}catch{return '';}
  }
  function tableSource(table,forPrint=false) {
    const box=node('p','source-note',table.source_note||'');
    const url=sourceFileUrl(table.source_file,forPrint);
    if(url){if(box.textContent)box.append(' ');const link=node('a','','Αρχείο πίνακα (CSV) ↗');link.href=url;link.target='_blank';link.rel='noopener noreferrer';box.append(link);}
    return box;
  }
  function printParallelTable(table) {
    const box=node('div','parallel-passages-print');
    const perPage=Math.max(1,Math.floor(Number(table.rows_per_page)||5));
    for(let offset=0;offset<table.rows.length;offset+=perPage){
      const chunk=node('div','parallel-passages-chunk');
      const el=node('table','lesson-table parallel-passages-table');
      el.append(node('caption','',offset?'Παράλληλα χωρία · συνέχεια':'Παράλληλα χωρία'));
      const head=node('thead'),headers=node('tr');
      for(const label of table.columns){const th=node('th','',label);th.scope='col';headers.append(th);}
      head.append(headers);el.append(head);
      const body=node('tbody');
      for(const row of table.rows.slice(offset,offset+perPage)){
        const tr=node('tr');
        row.forEach((text,index)=>{
          const cell=node('td');
          if(index===1&&text.includes('\n')){
            const [label,...lines]=text.split('\n');
            cell.append(node('strong','parallel-passage-verse',label),document.createTextNode('\n'+lines.join('\n')));
          }else cell.textContent=text;
          tr.append(cell);
        });
        body.append(tr);
      }
      el.append(body);chunk.append(el);box.append(chunk);
    }
    box.append(tableSource(table,true));return box;
  }
  function printTable(table) {
    if(table.layout==='parallel-passages')return printParallelTable(table);
    const box=node('div','print-table');
    const el=node('table','lesson-table');el.append(node('caption','',table.title||'Συγκριτικός πίνακας'));
    const head=node('thead'),headers=node('tr');table.columns.forEach(label=>{const th=node('th','',label);th.scope='col';headers.append(th);});head.append(headers);el.append(head);
    const body=node('tbody');table.rows.forEach(row=>{const tr=node('tr');row.forEach((text,i)=>{const cell=node(i===0?'th':'td','',text);if(i===0)cell.scope='row';tr.append(cell);});body.append(tr);});el.append(body);box.append(el,tableSource(table,true));return box;
  }
  function addReaderTable(table,state,page) {
    for(let i=0;i<table.rows.length;i++){
      const row=table.rows[i];state.body=createLeaf(page);state.contextHeading=row[0];
      state.body.append(node('p','eyebrow',sourceLabel(page)+' · πίνακας '+(i+1)+'/'+table.rows.length));
      if(i===0)state.body.append(node('p','table-caption',table.title||'Συγκριτικός πίνακας'));
      state.body.append(node('h3','table-object',row[0]));
      for(let j=1;j<row.length;j++){
        const field=node('dl','table-field');field.append(node('dt','',table.columns[j]),node('dd','',row[j]));addUnit(field,state,page);
      }
      if(i===table.rows.length-1)addUnit(tableSource(table),state,page);
    }
    delete state.contextHeading;
  }
  function sourceLabel(page) {return `${page.sourceTitle||data.title} · ενότητα ${page.sourcePage??page.number}`;}
  function createLeaf(page=null) {
    const leaf=node('article','leaf');leaf.style.display='block';leaf.style.visibility='hidden';
    if(page){leaf.dataset.sourceKey=(page.sourceBook||'')+'-'+(page.id||page.sourcePage||page.number);leaf.dataset.sectionId=page.id||'';if(page.layout)leaf.dataset.layout=page.layout;}
    const body=node('div','leaf-body');leaf.append(body);
    const footer=node('div','folio');footer.append(node('span','',p