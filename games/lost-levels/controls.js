window.TOUCH = {joy:true,look:true,pause:"Escape",buttons:[
  {t:"Use",c:"KeyE"},{t:"Jump",c:"Space"},{t:"Run",c:"ShiftLeft"},{t:"Light",c:"KeyF"},
  {t:"Crouch",c:"KeyC"},{t:"Drink",c:"KeyQ"},{t:"Swap",c:"KeyR"},{t:"Night",c:"KeyN"},{t:"Notes",c:"Tab"}
]};
window.addEventListener('load',()=>{
  if(location.protocol==='file:' && !window.__bk) document.getElementById('status').textContent='Open through Pocket Arcade or a web server to load the 3D game.';
});
