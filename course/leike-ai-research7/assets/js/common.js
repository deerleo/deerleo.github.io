(function(){
  var root=document.documentElement;
  var saved=null; try{saved=localStorage.getItem('leike-theme')}catch(e){}
  if(saved) root.setAttribute('data-theme',saved);
  document.querySelectorAll('[data-act=theme]').forEach(function(b){
    b.addEventListener('click',function(){
      var next=root.getAttribute('data-theme')==='dark'?'light':'dark';
      root.setAttribute('data-theme',next);
      try{localStorage.setItem('leike-theme',next)}catch(e){}
      b.textContent=next==='dark'?'浅色':'深色';
    });
  });
  document.querySelectorAll('[data-copy]').forEach(function(b){
    b.addEventListener('click',function(){
      var el=document.getElementById(b.getAttribute('data-copy'));
      if(!el) return;
      var text=el.innerText;
      function done(){var old=b.textContent;b.textContent='已复制';setTimeout(function(){b.textContent=old},1200)}
      if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(text).then(done).catch(fallback)}else{fallback()}
      function fallback(){var t=document.createElement('textarea');t.value=text;document.body.appendChild(t);t.select();try{document.execCommand('copy')}catch(e){}document.body.removeChild(t);done()}
    });
  });
})();
