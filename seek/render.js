/* WebGL2 繪圖：場景＋深度位移＋遮擋＋燈光。座標一律用場景像素（1536×1024）。 */
const Render = (() => {
  const COMMON = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D uMap,uLight;uniform highp usampler2D uBaseT;uniform vec2 uOff,uPtr;uniform vec3 uAmb;uniform float uLit,uT,uGlow,uNight;
const vec2 WH=vec2(1536.,1024.);
ivec4 mapAt(vec2 q){return ivec4(texelFetch(uMap,clamp(ivec2(q*2.),ivec2(0),ivec2(3071,2047)),0)*255.+.5);}
float baseOf(int id){return float(texelFetch(uBaseT,ivec2(id,0),0).r);}
vec2 toScene(vec2 p){vec2 q=p;for(int i=0;i<3;i++)q=p-uOff*(float(mapAt(q).b)/255.-.5);return q;}
vec4 L(vec2 q){return texture(uLight,q/WH)*exp(-max(max(-q.y,q.y-1024.),0.)/40.);} // 地圖外面燈光很快變暗
vec3 lit(vec3 c,vec2 q,float em){vec4 l=L(q);float fl=.93+.07*sin(uT*7.+q.x*.02)*sin(uT*3.1);
 float d=length((q-uPtr)*vec2(1.,1.25));float torch=uGlow*exp(-d*d/9000.);
 vec3 o=c*(uAmb+vec3(1.25,.80,.42)*(l.r*fl+torch)*uLit);return mix(o,vec3(1.,.80,.42)*(.55+.6*c),clamp(em*uLit*fl,0.,.85));}
float grain(vec2 q){vec2 i=floor(q*2.7);return fract(sin(dot(i,vec2(12.9898,78.233)))*43758.5453)-.5;}
vec3 night(vec3 c,vec2 q){float l=L(q).r;float d=length((q-uPtr)*vec2(1.,1.25));float fl=1.+.07*l*(sin(uT*6.+q.x*.03)+sin(uT*2.7+q.y*.02));
 return c*fl*(1.+vec3(1.9,1.25,.55)*uGlow*exp(-d*d/9000.));}
`;
  const QUAD = `#version 300 es
in vec2 a;uniform vec4 uView;uniform vec4 uRect;out vec2 vP;out vec2 vA;
void main(){vA=a;vP=uRect.xy+a*uRect.zw;vec2 s=(vP-uView.xy)*uView.zw;gl_Position=vec4(s.x*2.-1.,1.-s.y*2.,0.,1.);}`;
  const SCENE = COMMON + `uniform sampler2D uScene,uDark,uEdge;uniform vec4 uShake;uniform int uHover;in vec2 vP;out vec4 o;
void main(){vec2 q=toScene(vP);bool far=q.y<0.||q.y>1024.;ivec4 m=far?ivec4(0):mapAt(q);float w=float(m.g)/255.;
 if(w>.02){q+=w*vec2(sin(q.y*.22+uT*1.4)+sin(q.y*.09-uT*.8),.5*sin(q.x*.12+uT*1.1))*.9;}
 if(m.r==int(uShake.x)&&m.r>0){vec2 r=q-vec2(uShake.y*clamp((uShake.z-q.y)/uShake.w,0.,1.2),0.);if(mapAt(r).r==m.r)q=r;}
 vec3 c=texture(uScene,q/WH).rgb,n=texture(uDark,q/WH).rgb;
 if(far){vec2 K=vec2(1./1536.,2./1872.),gx=dFdx(q)*K,gy=dFdy(q)*K,e=vec2(q.x,q.y<0.?max(q.y,-279.)+280.:min(q.y,1202.)-1020.+284.)*K;c=textureGrad(uEdge,e,gx,gy).rgb;n=textureGrad(uEdge,e+vec2(0.,.5),gx,gy).rgb;} // 地圖外的樹林
 if(m.r==uHover&&m.r>0){c=c*1.1+.03;n=n*1.18+.03;}
 float sp=w*smoothstep(1.72,2.,sin(q.x*.21+uT)+sin(q.y*.35-uT*1.3+q.x*.04));c+=sp*.10;n+=sp*vec3(.08,.10,.16);
 o=vec4(mix(lit(c,q,L(q).g),night(n,q),uNight)*(1.+grain(q)*.07),1.);}`;
  const SPRITE = COMMON + `uniform sampler2D uTex;uniform vec4 uUV;uniform float uBase,uAlpha,uWarm;uniform int uRoom,uMode,uSite;in vec2 vP;in vec2 vA;out vec4 o;
float one(ivec2 t){ivec4 m=ivec4(texelFetch(uMap,clamp(t,ivec2(0),ivec2(3071,2047)),0)*255.+.5);int id=m.r;if(uRoom==2)return m.g==uSite?1.:0.;if(uRoom==1){if(id>=120)return 1.;if(id<100)return 0.;return baseOf(id)>uBase?0.:1.;}float b=id>=100?560.:baseOf(id);return b>uBase?0.:1.;}
float bil(vec2 q){vec2 f=fract(q);ivec2 t=ivec2(floor(q));return mix(mix(one(t),one(t+ivec2(1,0)),f.x),mix(one(t+ivec2(0,1)),one(t+ivec2(1,1)),f.x),f.y);}
float vis(vec2 p){vec2 q=toScene(p)*2.-.5;float v=bil(q);if(uRoom==0&&v<1.)v=max(v,max(max(bil(q+vec2(1.5,0.)),bil(q-vec2(1.5,0.))),max(bil(q+vec2(0.,1.5)),bil(q-vec2(0.,1.5)))));return smoothstep(.3,.7,v);} // 往外多畫一點點，蓋住前景切邊露出的地面
void main(){float v=vis(vP);if(v<=0.)discard;
 if(uMode==1){float r=length(vA-.5)*2.;o=vec4(0.,0.,0.,smoothstep(1.,.35,r)*.34*v);return;}
 vec4 c=texture(uTex,uUV.xy+vA*uUV.zw);if(c.a<.01)discard;vec3 k=c.rgb/c.a;if(uMode==2){vec4 n=texture(uTex,uUV.xy+vec2(0.,.5)+vA*uUV.zw);float wl=L(vP).r*uWarm;o=vec4(mix(lit(k,vP,0.),night(n.rgb/max(n.a,.01)+k*wl*vec3(.62,.36,.04),vP),uNight),1.)*c.a*v;return;}o=vec4(lit(k,vP,0.)*(1.+grain(vP)*.07),1.)*c.a*v*uAlpha;}`;
  const DOORV = `#version 300 es
in vec2 a;uniform vec4 uView,uRect;uniform vec2 uHinge;uniform vec2 uShift;out vec2 vA;out vec2 vP;
void main(){vA=a;vP=uRect.xy+a*uRect.zw;vec2 p=vP;float d=p.x-uHinge.x;p=vec2(uHinge.x+d*cos(uHinge.y),p.y+d*sin(uHinge.y)*.30)+uShift;vec2 s=(p-uView.xy)*uView.zw;gl_Position=vec4(s.x*2.-1.,1.-s.y*2.,0.,1.);}`;
  const DOORF = COMMON + `uniform sampler2D uTex;uniform vec4 uUV;uniform float uAlpha,uShade;in vec2 vA;in vec2 vP;out vec4 o;
void main(){vec4 c=texture(uTex,uUV.xy+vA*uUV.zw);if(c.a<.01)discard;vec4 n=texture(uTex,uUV.xy+vec2(0.,.5)+vA*uUV.zw);
 o=vec4(mix(lit(c.rgb/c.a,vP,L(vP).b),night(n.rgb/max(n.a,.01),vP),uNight)*uShade,1.)*c.a*uAlpha;}`;
  // 小地方：先畫打開的樣子，再把原本的外殼掀走
  const SPOT = COMMON + `uniform sampler2D uTex,uScene,uDark;uniform vec4 uUV,uBox;uniform vec2 uLift;uniform float uAlpha;uniform int uLid;in vec2 vP;out vec4 o;
void main(){if(uLid>0){vec2 q=toScene(vP-uLift);if(mapAt(q).r!=uLid)discard;o=vec4(mix(lit(texture(uScene,q/WH).rgb,q,L(q).g),night(texture(uDark,q/WH).rgb,q),uNight),1.)*uAlpha;return;}
 vec2 q=toScene(vP),l=(q-uBox.xy)/uBox.zw;if(l.x<0.||l.y<0.||l.x>1.||l.y>1.)discard;vec4 c=texture(uTex,uUV.xy+l*uUV.zw),n=texture(uTex,uUV.xy+vec2(0.,.5)+l*uUV.zw);if(c.a<.01)discard;
 o=vec4(mix(lit(c.rgb/c.a,q,0.),night(n.rgb/max(n.a,.01),q),uNight),1.)*c.a*uAlpha;}`;
  let gl, P = {}, T = {}, cv;
  function prog(v, f) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u };
  }
  function tex(unit, img, mode) {
    const t = gl.createTexture(); if (T[unit]) gl.deleteTexture(T[unit]); T[unit] = t; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); const near = mode === 'near', mip = mode === 'mip' && !lite;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, near ? gl.NEAREST : mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    if (img.dot) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, img.data); else if (img.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, img.w, img.h, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, img.data); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  }
  // 燈光圖：R=光暈 G=場景發亮處 B=外牆窗戶
  function lights() {
    const c = document.createElement('canvas'); c.width = 768; c.height = 512; const g = c.getContext('2d'); g.scale(.5, .5); g.fillStyle = '#000'; g.fillRect(0, 0, 1536, 1024); g.globalCompositeOperation = 'lighter';
    const halo = (x, y, r, a = .8) => { const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, `rgba(255,0,0,${a})`); k.addColorStop(.35, `rgba(255,0,0,${a * .45})`); k.addColorStop(1, 'rgba(255,0,0,0)'); g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2); };
    const em = (x, y, w, h, ch = '0,255,0') => { g.fillStyle = `rgba(${ch},.8)`; g.fillRect(x - w / 2, y - h / 2, w, h); };
    const orb = (x, y, r) => { g.fillStyle = 'rgba(0,255,0,.85)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    const L = D.lights; L.halo.forEach(q => halo(...q)); L.orb.forEach(q => orb(...q)); L.em.forEach(q => em(...q)); L.lit.forEach(([x, y, w, h]) => { em(x, y, w, h); halo(x, y + 10, 75, .4); }); L.win.forEach(q => em(...q, '0,0,255'));
    return c;
  }
  let lite = 0, up = false, D, F, lost = false, blank = true; // D = 場景設定，F = 場景資料
  function build() {
    P.scene = prog(QUAD, SCENE); P.sprite = prog(QUAD, SPRITE); P.door = prog(DOORV, DOORF); P.spot = prog(QUAD, SPOT);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    T = {}; had = [];
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  let had = [];
  const UNIT = { map: 0, scene: 3, front: 5, night: 6, spots: 7, props: 8, edge: 10 }, DOT = { data: new Uint8Array([0, 0, 0, 255]), dot: true };
  return {
    restored: null, // 顯示卡內容遺失又回來時（例如手機切到別的 app），由 game.js 重新載入
    // 換場景：先 begin 放掉舊的圖，再一張一張 put，最後 end。同一時間只有一張圖是解開的，手機記憶體才夠
    begin(canvas, scene, small) {
      up = false; lite = small; D = scene; F = scene.data;
      if (!gl) {
        cv = canvas; gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) return false;
        if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return false;
        cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; blank = true; }); cv.addEventListener('webglcontextrestored', () => { lost = false; this.restored?.(); });
      }
      if (lost) return true; if (blank) { build(); blank = false; } for (const k in UNIT) tex(UNIT[k], DOT);
      tex(1, lights()); return true;
    },
    put(name, img) { if (!lost && !blank) tex(UNIT[name], img || DOT, name === 'map' ? 'near' : 'mip'); },
    gone: () => lost,
    chars(i, img) { if (!lost && !blank && had[i] !== img) { tex([4, 9][i], img, 'mip'); had[i] = img; } },
    end(base) { if (!lost && !blank) tex(2, { data: base, w: 256, h: 1 }, 'near'); up = true; },
    // s: {view:[x,y,w,h], off, ptr, amb, lit, glow, t, shake, hover, doors:[4], sprites:[…]}
    draw(s) {
      if (lost || blank || !up) return; gl.viewport(0, 0, cv.width, cv.height); const v = [s.view[0], s.view[1], 1 / s.view[2], 1 / s.view[3]];
      const use = q => { gl.useProgram(q.p); const u = q.u; gl.uniform4fv(u.uView, v); gl.uniform1i(u.uMap, 0); gl.uniform1i(u.uLight, 1); gl.uniform1i(u.uBaseT, 2); gl.uniform2fv(u.uOff, s.off); gl.uniform2fv(u.uPtr, s.ptr); gl.uniform3fv(u.uAmb, s.amb); gl.uniform1f(u.uLit, s.lit); gl.uniform1f(u.uT, s.t); gl.uniform1f(u.uGlow, s.glow); gl.uniform1f(u.uNight, s.night); return u; };
      let u = use(P.scene); gl.uniform1i(u.uScene, 3); gl.uniform1i(u.uDark, 6); gl.uniform1i(u.uEdge, 10); gl.uniform4fv(u.uRect, s.view); gl.uniform4fv(u.uShake, s.shake); gl.uniform1i(u.uHover, s.hover); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      const batch = room => {
        u = use(P.sprite); gl.uniform1i(u.uTex, 4); gl.uniform1i(u.uRoom, room); gl.uniform1f(u.uWarm, D.snow ? 1 : 0); // 雪村的夜景是調出來的，散放物件要另外補燈光
        if (room) { gl.uniform3fv(u.uAmb, s.amb.map((v, i) => v + ([1, .84, .68][i] - v) * s.night)); gl.uniform1f(u.uLit, s.lit * .25 * (1 - s.night)); } // 屋裡有燈，不吃夜色
        for (const k of s.sprites) {
          if ((k.site ? 2 : k.room ? 1 : 0) !== room) continue; if (k.site) { if (s.spots[k.site - 1] <= 0) continue; gl.uniform1i(u.uSite, k.site); } const d = (k.site ? k.by : k.room ? 560 : k.y) / 1050 - .5, X = k.x + s.off[0] * d, Y = k.y + s.off[1] * d;
          if (X < s.view[0] - 60 || X > s.view[0] + s.view[2] + 60 || Y < s.view[1] - 20 || Y > s.view[1] + s.view[3] + 90) continue;
          gl.uniform1f(u.uBase, k.y); const c = k.c; if (!k.noShadow) { gl.uniform1i(u.uMode, 1); const sw = c.w * .78; gl.uniform4f(u.uRect, X - sw / 2, Y - 5.5, sw, 9); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
          gl.uniform1i(u.uMode, k.prop ? 2 : 0); gl.uniform1i(u.uTex, k.prop ? 8 : c.s ? 9 : 4); gl.uniform1f(u.uAlpha, 1); const sx = k.sx, h = c.h * k.sy, w = c.w * sx, fx = k.flip ? 1 - c.fx : c.fx, [ux, uy, uw, uh] = c.uv, [W, AH] = k.prop ? [1, 1] : (c.s ? SNOW : DATA).atlas;
          gl.uniform4f(u.uRect, X - w * fx + (k.dx || 0), Y - h - k.hop, w, h); gl.uniform4f(u.uUV, (k.flip ? ux + uw : ux) / W, uy / AH, (k.flip ? -uw : uw) / W, uh / AH); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      };
      if (s.spots.some(o => o > 0)) {
        u = use(P.spot); gl.uniform1i(u.uTex, 7); gl.uniform1i(u.uScene, 3); gl.uniform1i(u.uDark, 6); const box = (b, m) => gl.uniform4f(u.uRect, b[0] - m, b[1] - m, b[2] - b[0] + m * 2, b[3] - b[1] + m * 2);
        s.spots.forEach((o, i) => { if (o <= 0) return; const p = F.spots[i], b = p.box; box(b, 14); gl.uniform1i(u.uLid, 0); gl.uniform4f(u.uBox, b[0], b[1], b[2] - b[0], b[3] - b[1]); gl.uniform4fv(u.uUV, p.uv); gl.uniform1f(u.uAlpha, s.modes[i] === 'tree' ? o : Math.min(1, o * 6)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); });
        batch(2); u = use(P.spot); gl.uniform1i(u.uTex, 7); gl.uniform1i(u.uScene, 3); gl.uniform1i(u.uDark, 6);
        s.spots.forEach((o, i) => { if (o <= 0 || o >= 1 || s.modes[i] === 'tree') return; const rock = s.modes[i] === 'rock'; const e = o * o * (3 - 2 * o); box(F.spots[i].box, 70); gl.uniform1i(u.uLid, s.lids[i]); gl.uniform2f(u.uLift, rock ? -30 * e : 0, rock ? 3 * e : -34 * e); gl.uniform1f(u.uAlpha, (1 - o) ** 1.5); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); });
      }
      batch(1);
      u = use(P.door); gl.uniform1i(u.uTex, 5); const f = F.front, d = 560 / 1050 - .5; gl.uniform2f(u.uShift, s.off[0] * d, s.off[1] * d); gl.uniform4f(u.uRect, f.x0, f.y0, f.x1 - f.x0, f.y1 - f.y0);
      s.doors.map((o, i) => [o, i]).sort((a, b) => a[0] - b[0]).forEach(([o, i]) => { const a = o * 1.75, al = Math.min(1, (1 - o) * 4); if (al <= 0) return; gl.uniform2f(u.uHinge, f.hinge, a); gl.uniform4f(u.uUV, i / 4, 0, .25, .5); gl.uniform1f(u.uAlpha, al); gl.uniform1f(u.uShade, 1 - .3 * Math.sin(a)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); });
      batch(0);
    }
  };
})();
