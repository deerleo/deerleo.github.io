window.DEMO = {
  esc: function(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')},
  csv: function(text, sep){
    sep = sep || ',';
    var lines = text.replace(/\r/g,'').trim().split('\n');
    var head = lines.shift().split(sep);
    return lines.filter(function(l){return l.trim()!==''}).map(function(l){
      var cells = l.split(sep), o = {};
      head.forEach(function(h,i){o[h] = (cells[i]||'').trim()});
      return o;
    });
  },
  table: function(el, headers, rows){
    var html = '<thead><tr>' + headers.map(function(h){return '<th>'+DEMO.esc(h)+'</th>'}).join('') + '</tr></thead><tbody>';
    html += rows.map(function(r){return '<tr>' + headers.map(function(h){return '<td>'+DEMO.esc(r[h])+'</td>'}).join('') + '</tr>'}).join('');
    el.innerHTML = html + '</tbody>';
  },
  bars: function(el, data, opt){
    opt = opt || {};
    var w = opt.width || 420, h = opt.height || 220, pad = 34;
    var max = Math.max.apply(null, data.map(function(d){return d.v})) || 1;
    var bw = (w - pad*2) / data.length * 0.62;
    var gap = (w - pad*2) / data.length;
    var svg = '<svg viewBox="0 0 '+w+' '+h+'" width="100%" role="img" aria-label="柱状图" style="max-width:'+w+'px">';
    svg += '<line x1="'+pad+'" y1="'+(h-pad)+'" x2="'+(w-pad)+'" y2="'+(h-pad)+'" stroke="#DCDCE0"/>';
    data.forEach(function(d,i){
      var bh = (h - pad*2) * d.v / max;
      var x = pad + i*gap + (gap-bw)/2, y = h - pad - bh;
      svg += '<rect x="'+x.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+bw.toFixed(1)+'" height="'+bh.toFixed(1)+'" fill="'+(opt.color||'#FB3C31')+'"/>';
      svg += '<text x="'+(x+bw/2).toFixed(1)+'" y="'+(y-5).toFixed(1)+'" text-anchor="middle" font-size="11" fill="#3A3A3C">'+d.v+'</text>';
      svg += '<text x="'+(x+bw/2).toFixed(1)+'" y="'+(h-pad+16)+'" text-anchor="middle" font-size="11" fill="#8A8A8E">'+DEMO.esc(d.k)+'</text>';
    });
    svg += '</svg>';
    el.innerHTML = svg;
  },
  fill: function(id, text){var el=document.getElementById(id); if(el) el.textContent=text;}
};
