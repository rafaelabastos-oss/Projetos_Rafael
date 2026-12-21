/* Mundo Renda: renderer 3D WebGL leve, sem dependências nem conexão. */
'use strict';

var World3D = (function () {
  var TILE = 2.35, ISO_EDGE_PIXELS = 32, CAMERA_ELEVATION = Math.asin(0.5),
    W = World.w.W, H = World.w.H, FLOATS = 13;
  var cv, fxCanvas, fx, gl, program, buffer, loc, enabled = false, failed = false, failureReason = '';
  var mapVersion = -1, sceneMapVersion = -1, terrainCount = 0, shoreCount = 0,
    coastWallVertices = 0, sceneKey = '', sceneQuality = '';
  var sceneTileCount = 0, sceneTerrainKinds = {}, sceneObjectKinds = {}, sceneTreeProfiles = {},
    sceneModelObjectKinds = {}, sceneModelProfiles = {}, sceneModelVerticesById = {},
    sceneTallModelCount = 0, sceneModernFacadeCount = 0, sceneSmoothVertexCount = 0,
    sceneModelObjectCount = 0, sceneContactShadowVertices = 0,
    sceneContactShadowObjects = 0, sceneWindVertexCount = 0, modelObjectsDrawn = 0,
    modelObjectKinds = {}, roadSegmentCount = 0, spriteObjectsDrawn = 0,
    residentSpritesDrawn = 0, vehicleSpritesDrawn = 0,
    spriteObjectKinds = {}, mapIndicatorsDrawn = { badges: 0, alerts: 0 }, speechBubblesDrawn = 0,
    worldFloatsDrawn = 0, projectedMarksDrawn = { paths: 0, selected: false, hover: false,
      preview: false, farmPreview: null },
    roadNodeCount = 0, sceneBridgeAxes = { i: 0, j: 0, mixed: 0, isolated: 0 },
    sceneGenericFallbackCount = 0,
    sceneBounds = { i0: 0, i1: -1, j0: 0, j1: -1 }, worldListenerAttached = false;
  var mesh = [], terrainMesh = [], objectMesh = [], characterBuffer, markBuffer, markArray = null, objectMeshCount = 0;
  var terrainAtlas, terrainAtlasKey = '', terrainMipmaps = false, terrainAnisotropy = 1;
  var sceneTime = 0, dpr = 1, pixelCap = 1.35, yaw = Math.PI / 4;
  var camera = { target: [0, 0, 0], eye: [0, 1, 1], right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1], halfWidth: 1, halfHeight: 1, vp: null };
  var VERTEX = [
    'precision mediump float;',
    'attribute vec3 aPosition;',
    'attribute vec3 aNormal;',
    'attribute vec4 aColor;',
    'attribute vec2 aUv;',
    'attribute float aSurface;',
    'uniform mat4 uViewProjection;',
    'uniform float uTime;',
    'varying vec3 vNormal;',
    'varying vec4 vColor;',
    'varying vec3 vPosition;',
    'varying float vWater;',
    'varying float vWind;',
    'varying vec2 vUv;',
    'varying float vSurface;',
    'void main(){',
    '  vec3 p=aPosition;',
    '  vWater=step(0.99,aColor.a);',
    '  vWind=step(0.86,aColor.a)*(1.0-vWater);',
    '  p.x+=sin(uTime*1.15+aPosition.x*0.8+aPosition.z*0.4)*max(aPosition.y,0.0)*0.045*vWind;',
    '  if(vWater>0.5) p.y+=sin(p.x*1.7+uTime*1.5)*0.035+cos(p.z*1.2-uTime)*0.025;',
    '  vPosition=p; vNormal=aNormal; vColor=aColor; vUv=aUv; vSurface=aSurface;',
    '  gl_Position=uViewProjection*vec4(p,1.0);',
    '}'
  ].join('\n');
  var FRAGMENT = [
    'precision mediump float;',
    'uniform vec3 uSun;',
    'uniform vec3 uCameraPosition;',
    'uniform float uNight;',
    'uniform float uTime;',
    'uniform float uColorStyle;',
    'uniform float uUseTerrainAtlas;',
    'uniform float uTerrainDetail;',
    'uniform sampler2D uTerrainAtlas;',
    'varying vec3 vNormal;',
    'varying vec4 vColor;',
    'varying vec3 vPosition;',
    'varying float vWater;',
    'varying float vWind;',
    'varying vec2 vUv;',
    'varying float vSurface;',
    'float terrainHash(vec2 p){',
    '  return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);',
    '}',
    'float terrainNoise(vec2 p){',
    '  vec2 cell=floor(p),local=fract(p);',
    '  local=local*local*(3.0-2.0*local);',
    '  float a=terrainHash(cell),b=terrainHash(cell+vec2(1.0,0.0));',
    '  float c=terrainHash(cell+vec2(0.0,1.0)),d=terrainHash(cell+vec2(1.0,1.0));',
    '  return mix(mix(a,b,local.x),mix(c,d,local.x),local.y);',
    '}',
    'void main(){',
    '  vec3 n=normalize(vNormal);',
    '  float sun=max(dot(n,normalize(uSun)),0.0);',
    '  float cheerful=step(1.5,uColorStyle);',
    '  float stylized=step(0.5,uColorStyle);',
    '  float classicLight=mix(0.52,0.86,sun)*(1.0-uNight*0.50);',
    '  float naturalLight=mix(0.64,0.94,sun)*(1.0-uNight*0.34);',
    '  float cheerfulLight=mix(0.70,1.00,sun)*(1.0-uNight*0.28);',
    '  float light=mix(classicLight,mix(naturalLight,cheerfulLight,cheerful),stylized);',
    '  vec3 color=vColor.rgb*(light+min(vColor.a,0.12));',
    '  if(vSurface < -2.5){',
    '    color=vec3(0.035,0.045,0.035);',
    '  } else if(vSurface < -1.5){',
    '    vec2 shore=vPosition.xz;',
    '    float drift=sin(shore.x*1.25+shore.y*0.72-uTime*1.15+sin(shore.y*0.61)*0.48);',
    '    float fleck=terrainNoise(shore*1.7+vec2(uTime*0.025,-uTime*0.018));',
    '    float foam=clamp(0.52+drift*0.11+(fleck-0.5)*0.18,0.34,0.74);',
    '    float foamLight=mix(0.66,1.0,1.0-uNight*0.72);',
    '    color=mix(vColor.rgb*foamLight,vec3(0.82,0.93,0.88)*foamLight,foam);',
    '  } else if(vWater>0.5){',
    '    vec3 viewDir=normalize(uCameraPosition-vPosition);',
    '    float waveA=sin(vPosition.x*1.45+vPosition.z*0.75+uTime*0.8);',
    '    float waveB=cos(vPosition.z*1.85-vPosition.x*0.65-uTime*0.56);',
    '    vec3 waterNormal=normalize(n+vec3(waveA*0.13,0.0,waveB*0.13));',
    '    float facing=max(dot(waterNormal,viewDir),0.0);',
    '    float fresnel=pow(1.0-facing,3.0);',
    '    float ripple=pow(max(0.0,sin((vPosition.x+vPosition.z)*4.2+uTime*1.3)),18.0);',
    '    float specular=pow(max(dot(reflect(-normalize(uSun),waterNormal),viewDir),0.0),48.0);',
    '    vec3 deep=vec3(0.025,0.13,0.23)*(1.0-uNight*0.48);',
    '    vec3 water=vec3(0.075,0.34,0.49)*(0.76+sun*0.36);',
    '    water=mix(water,vec3(0.045,0.52,0.68),cheerful*0.32);',
    '    water=mix(water,vec3(0.25,0.68,0.69),fresnel*0.54+ripple*0.12);',
    '    water+=vec3(1.0,0.84,0.58)*specular*(1.0-uNight*0.86)*0.82;',
    '    color=mix(deep,water,0.68);',
    '  } else if(vSurface>=5.5&&vSurface<6.5){',
    '    float roadLight=mix(0.88,0.66,uNight);',
    '    vec3 dirt=vec3(0.78,0.59,0.38);',
    '    if(uTerrainDetail>0.0){',
    '      float broad=terrainNoise(vPosition.xz*0.08);',
    '      float medium=terrainNoise(vPosition.xz*0.42);',
    '      float grain=terrainNoise(vPosition.xz*1.2);',
    '      dirt*=1.0+((broad-0.5)*0.42+(medium-0.5)*0.22+(grain-0.5)*0.08)*uTerrainDetail;',
    '    }',
    '    color=dirt*roadLight;',
    '  } else if(vSurface>=0.0 && uUseTerrainAtlas>0.5){',
    '    float col=mod(vSurface,2.0),row=floor(vSurface/2.0);',
    '    vec2 uv=(vec2(col,row)+clamp(vUv,vec2(0.00049),vec2(0.99951)))/vec2(2.0,4.0);',
    '    float roadLight=mix(0.88,0.66,uNight);',
    '    float materialLight=mix(light+min(vColor.a,0.12),roadLight,step(5.5,vSurface));',
    '    color=texture2D(uTerrainAtlas,uv).rgb*materialLight;',
    '  }',
    '  if(vSurface>=0.0&&vSurface<5.5&&uTerrainDetail>0.0){',
    '    float broad=terrainNoise(vPosition.xz*0.82);',
    '    float grain=terrainNoise(vPosition.xz*3.6);',
    '    color*=1.0+((broad-0.5)*0.14+(grain-0.5)*0.035)*uTerrainDetail;',
    '    float vegetation=1.0-step(2.5,vSurface);',
    '    color=mix(color,color*vec3(0.95,1.025,0.94),vegetation*max(0.0,broad-0.48)*0.22*uTerrainDetail);',
    '    float rocky=step(4.5,vSurface),slope=1.0-clamp(n.y,0.0,1.0);',
    '    color=mix(color,color*vec3(0.91,0.96,1.04),rocky*slope*0.20*uTerrainDetail);',
    '  }',
    '  float luminance=dot(color,vec3(0.2126,0.7152,0.0722));',
    '  vec3 vivid=mix(vec3(luminance),color,1.12)*1.06+vec3(0.012,0.012,0.008);',
    '  vec3 natural=mix(vec3(luminance),color,1.06)*1.035+vec3(0.008,0.008,0.006);',
    '  color=mix(color,mix(natural,vivid,cheerful),stylized);',
    '  float facade=step(-2.5,vSurface)*step(vSurface,-0.5)*(1.0-step(vSurface,-1.5));',
    '  float windowGlow=smoothstep(0.07,0.28,vColor.a)*(1.0-vWind)*(1.0-vWater)*uNight*facade;',
    '  color+=vec3(1.0,0.64,0.28)*windowGlow*0.72;',
    '  vec3 viewDirection=normalize(uCameraPosition-vPosition);',
    '  float highlight=pow(max(dot(n,normalize(normalize(uSun)+viewDirection)),0.0),24.0);',
    '  color+=vec3(1.0,0.94,0.82)*highlight*facade*(1.0-vWater)*0.09;',
    '  color.g+=vWind*max(0.0,sin(uTime*1.15+vPosition.x*0.8+vPosition.z*0.4))*0.025;',
    '  float fog=smoothstep(55.0,120.0,length(vPosition-uCameraPosition));',
    '  float horizon=clamp(0.62-vPosition.y*0.012,0.28,0.72);',
    '  vec3 classicSky=mix(vec3(0.70,0.82,0.84),vec3(0.25,0.52,0.72),horizon);',
    '  vec3 cheerfulSky=mix(vec3(0.72,0.90,0.99),vec3(0.16,0.52,0.88),horizon);',
    '  vec3 sky=mix(classicSky,cheerfulSky,cheerful);',
    '  sky=mix(sky,mix(vec3(0.035,0.065,0.14),vec3(0.10,0.18,0.30),cheerful),uNight);',
    '  float fogAmount=fog*mix(0.76,0.58,cheerful);',
    '  color=mix(color,sky,fogAmount);',
    '  float floorLight=mix(0.0,mix(0.075,0.13,cheerful),stylized);',
    '  color+=max(0.0,floorLight-dot(color,vec3(0.2126,0.7152,0.0722)));',
    '  gl_FragColor=vec4(color,vSurface < -2.5?vColor.a:1.0);',
    '}'
  ].join('\n');

  function roundedBox(ctx,x,y,w,h,r) {
    ctx.beginPath();
    ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);
    ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
    ctx.lineTo(x+r,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r);
    ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath();ctx.fill();
  }

  function compile(type, source) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      var message = gl.getShaderInfoLog(sh) || 'WebGL shader compilation failed';
      gl.deleteShader(sh);
      throw new Error(message);
    }
    return sh;
  }

  function init(gameCanvas) {
    if (cv) return !failed;
    if (!worldListenerAttached) {
      World.onChange(function () { mapVersion = -1; });
      worldListenerAttached = true;
    }
    cv = document.createElement('canvas');
    cv.id = 'world3d';
    cv.setAttribute('aria-hidden', 'true');
    gameCanvas.parentNode.insertBefore(cv, gameCanvas.nextSibling);
    fxCanvas = document.createElement('canvas');
    fxCanvas.id = 'world3d-fx';
    fxCanvas.setAttribute('aria-hidden', 'true');
    cv.parentNode.insertBefore(fxCanvas, cv.nextSibling);
    try {
      gl = cv.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'high-performance', depth: true, stencil: false });
      if (!gl) gl = cv.getContext('experimental-webgl', { alpha: true, antialias: true, depth: true });
      if (!gl) throw new Error('WebGL is not available');
      program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'WebGL program link failed');
      loc = {
        position: gl.getAttribLocation(program, 'aPosition'),
        normal: gl.getAttribLocation(program, 'aNormal'),
        color: gl.getAttribLocation(program, 'aColor'),
        uv: gl.getAttribLocation(program, 'aUv'),
        surface: gl.getAttribLocation(program, 'aSurface'),
        vp: gl.getUniformLocation(program, 'uViewProjection'),
        time: gl.getUniformLocation(program, 'uTime'),
        colorStyle: gl.getUniformLocation(program, 'uColorStyle'),
        sun: gl.getUniformLocation(program, 'uSun'),
        night: gl.getUniformLocation(program, 'uNight'),
        cameraPosition: gl.getUniformLocation(program, 'uCameraPosition'),
        useTerrainAtlas: gl.getUniformLocation(program, 'uUseTerrainAtlas'),
        terrainDetail: gl.getUniformLocation(program, 'uTerrainDetail'),
        terrainAtlas: gl.getUniformLocation(program, 'uTerrainAtlas')
      };
      buffer = gl.createBuffer();
      characterBuffer = gl.createBuffer();
      markBuffer = gl.createBuffer();
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.CULL_FACE);
      fx = fxCanvas.getContext('2d');
      resize(window.innerWidth, window.innerHeight);
      cv.addEventListener('webglcontextlost', function (event) {
        event.preventDefault();
        setEnabled(false);
        failed = true;
        failureReason = 'O contexto gráfico WebGL foi perdido. O mapa 2D permanece ativo; reinicie o jogo antes de tentar o 3D novamente.';
        if (Game.onGraphicsFailure) Game.onGraphicsFailure(failureReason);
      });
      cv.addEventListener('webglcontextrestored', function () {
        enabled = false; mapVersion = -1; sceneMapVersion = -1; sceneQuality = '';
        terrainAtlas = null; terrainAtlasKey = '';
      });
      failed = false;
      failureReason = '';
      return true;
    } catch (err) {
      failed = true;
      failureReason = err.message || String(err);
      if (fxCanvas.parentNode) fxCanvas.parentNode.removeChild(fxCanvas);
      fxCanvas = null; fx = null;
      if (cv.parentNode) cv.parentNode.removeChild(cv);
      cv = null;
      console.warn('Mundo Renda 3D is unavailable:', err.message || err);
      return false;
    }
  }

  function resize(width, height) {
    if (!cv) return;
    dpr = Math.min(window.devicePixelRatio || 1, Game.settings && Game.settings.quality === 'baixa' ? 1 : pixelCap);
    cv.width = Math.max(1, Math.round(width * dpr));
    cv.height = Math.max(1, Math.round(height * dpr));
    if (gl) gl.viewport(0, 0, cv.width, cv.height);
    if (fxCanvas) { fxCanvas.width = cv.width; fxCanvas.height = cv.height; }
  }

  function tileX(i) { return (i - (W - 1) / 2) * TILE; }
  function tileZ(j) { return (j - (H - 1) / 2) * TILE; }
  function cameraDistance() {
    var cssHeight = (cv && cv.clientHeight) || window.innerHeight || (cv && cv.height / dpr) || 1;
    var pixelsPerUnit = ISO_EDGE_PIXELS * Math.SQRT2 / TILE *
      Math.max(0.1, Render.cam.z);
    return Math.max(20, cssHeight / (2 * pixelsPerUnit) * 1.5 + 8);
  }
  function ground(i, j) {
    if (!World.inside(i, j)) return 0;
    var t = World.w.ter[j * W + i];
    var base = t === DATA.T.PEDRA ? 0.38 : t === DATA.T.AGUA ? 0 :
      t === DATA.T.AREIA ? 0.035 : t === DATA.T.TERRA ? 0.13 :
      t === DATA.T.CAMPO ? 0.19 : t === DATA.T.SECA ? 0.10 : 0.08;
    return base + (t === DATA.T.AGUA ? 0 :
      Math.sin(i * 0.22 + j * 0.11) * Math.cos(j * 0.17 - i * 0.08) * 0.012);
  }
  function cornerHeight(i, j, ci, cj) {
    var sx = ci ? i + 1 : i, sz = cj ? j + 1 : j, sum = 0, n = 0;
    for (var dz = -1; dz <= 0; dz++) for (var dx = -1; dx <= 0; dx++) {
      if (World.inside(sx + dx, sz + dz)) { sum += ground(sx + dx, sz + dz); n++; }
    }
    return n ? sum / n : ground(i, j);
  }
  function terrainHeightAt(i,j) {
    var ci=U.clamp(Math.floor(i+.5),0,W-1),cj=U.clamp(Math.floor(j+.5),0,H-1);
    if(World.w.ter[cj*W+ci]===DATA.T.AGUA)return 0;
    var fx=i-(ci-.5),fz=j-(cj-.5),
      h00=cornerHeight(ci,cj,0,0),h10=cornerHeight(ci,cj,1,0),
      h11=cornerHeight(ci,cj,1,1),h01=cornerHeight(ci,cj,0,1);
    if(fx<=fz)return h00*(1-fz)+h01*(fz-fx)+h11*fx;
    return h00*(1-fx)+h11*fz+h10*(fx-fz);
  }
  function tileSurface(i,j) {
    return terrainHeightAt(i,j);
  }
  function surfaceHeight(i,j) {
    return terrainHeightAt(U.clamp(i,0,W-1),U.clamp(j,0,H-1));
  }
  function rgba(hex, shade, emit) {
    var s = String(hex || '#68a94b').replace('#', '');
    if (s.length === 3) s = s[0]+s[0]+s[1]+s[1]+s[2]+s[2];
    var q = parseInt(s, 16);
    if (!isFinite(q)) q = 0x68a94b;
    var f = shade === undefined ? 1 : shade;
    return [((q >> 16) & 255) / 255 * f, ((q >> 8) & 255) / 255 * f, (q & 255) / 255 * f, emit || 0];
  }
  function put(p, n, c, uv, surface) {
    if(c[3]>=.86&&c[3]<.99)sceneWindVertexCount++;
    mesh.push(p[0],p[1],p[2],n[0],n[1],n[2],c[0],c[1],c[2],c[3],
      uv ? uv[0] : 0, uv ? uv[1] : 0, surface === undefined ? -1 : surface);
  }
  function triangle(a, b, c, color, uvA, uvB, uvC, surface) {
    var ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2], vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
    var nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx, m=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
    var n=[nx/m,ny/m,nz/m];
    put(a,n,color,uvA,surface); put(b,n,color,uvB,surface); put(c,n,color,uvC,surface);
  }
  function triangleFacing(a,b,c,color,hint) {
    var ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],
      vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2],
      nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    if(nx*hint[0]+ny*hint[1]+nz*hint[2]<0)triangle(a,c,b,color);
    else triangle(a,b,c,color);
  }
  function smoothTriangle(a,b,c,color,normalA,normalB,normalC) {
    put(a,normalA,color);put(b,normalB,color);put(c,normalC,color);
    sceneSmoothVertexCount+=3;
  }
  function quad(a, b, c, d, color) { triangle(a,b,c,color); triangle(a,c,d,color); }
  function foamQuad(a,b,c,d,color) {
    triangle(a,b,c,color,[0,0],[1,0],[1,1],-2);
    triangle(a,c,d,color,[0,0],[1,1],[0,1],-2);
  }
  function terrainQuad(a,b,c,d,color,surface) {
    triangle(a,d,c,color,[0,0],[0,1],[1,1],surface);
    triangle(a,c,b,color,[0,0],[1,1],[1,0],surface);
  }
  function roadStrip(x0,z0,y0,x1,z1,y1,width,surface) {
    var dx=x1-x0,dz=z1-z0,len=Math.hypot(dx,dz)||1,ox=-dz/len*width*.5,oz=dx/len*width*.5;
    var a=[x0+ox,y0,z0+oz],b=[x1+ox,y1,z1+oz],c=[x1-ox,y1,z1-oz],d=[x0-ox,y0,z0-oz];
    terrainQuad(a,b,c,d,rgba('#ffffff',1),surface);
    roadSegmentCount++;
  }
  function roadNode(x,z,y,width,surface) {
    roadNodeCount++;
    var center=[x,y,z],centerUv=[.5,.5],segments=12,radius=width*.5,color=rgba('#ffffff',1);
    for(var n=0;n<segments;n++){
      var a=n*Math.PI*2/segments,b=(n+1)*Math.PI*2/segments,
        p0=[x+Math.cos(a)*radius,y,z+Math.sin(a)*radius],
        p1=[x+Math.cos(b)*radius,y,z+Math.sin(b)*radius],
        uv0=[.5+Math.cos(a)*.5,.5+Math.sin(a)*.5],
        uv1=[.5+Math.cos(b)*.5,.5+Math.sin(b)*.5];
      triangle(center,p1,p0,color,centerUv,uv1,uv0,surface);
    }
  }
  function roadAt(i,j) {
    return World.inside(i,j)&&World.isRoad(World.w.obj[j*W+i]);
  }
  function tileQuad(i, j, y, color) {
    var x=tileX(i), z=tileZ(j);
    var a=[x-TILE/2,y,z-TILE/2], b=[x+TILE/2,y,z-TILE/2], c=[x+TILE/2,y,z+TILE/2], d=[x-TILE/2,y,z+TILE/2];
    quad(a,d,c,b,color);
  }
  function roadQuad(i,j,y,width,alongX,color) {
    var x=tileX(i),z=tileZ(j),along=TILE*.57,across=width*.5;
    var a=alongX?[x-along,y,z-across]:[x-across,y,z-along];
    var b=alongX?[x+along,y,z-across]:[x+across,y,z-along];
    var c=alongX?[x+along,y,z+across]:[x+across,y,z+along];
    var d=alongX?[x-along,y,z+across]:[x-across,y,z+along];
    quad(a,d,c,b,color);
  }
  function terrainColor(i, j, t) {
    var col = DATA.TERRAIN[t] ? DATA.TERRAIN[t].color : '#68a94b';
    var hash = ((i*374761393 + j*668265263) ^ ((i+j)*1274126177)) >>> 0;
    var noise = 0.90 + (hash % 100) / 500;
    if (t === DATA.T.AGUA) return [0.12,0.43,0.63,1];
    return rgba(col, noise, 0);
  }

  function cube(x,y,z,sx,sy,sz,color) {
    var x0=x-sx/2,x1=x+sx/2,y0=y,y1=y+sy,z0=z-sz/2,z1=z+sz/2;
    quad([x0,y0,z0],[x0,y0,z1],[x1,y0,z1],[x1,y0,z0],rgba('#847b6b',.7));
    quad([x0,y1,z1],[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],color);
    quad([x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],rgba('#6f6557',.72));
    quad([x1,y0,z0],[x1,y0,z1],[x1,y1,z1],[x1,y1,z0],rgba('#d8c9a5',.91));
    quad([x1,y0,z1],[x0,y0,z1],[x0,y1,z1],[x1,y1,z1],rgba('#776d60',.84));
    quad([x0,y0,z1],[x0,y0,z0],[x0,y1,z0],[x0,y1,z1],rgba('#b6a78e',.96));
  }
  function roundedFootprint(x,z,sx,sz,radius,steps) {
    var hx=sx*.5,hz=sz*.5,r=Math.max(.001,Math.min(radius,hx*.48,hz*.48)),
      corners=[
        [x+hx-r,z-hz+r,-Math.PI*.5,0],
        [x+hx-r,z+hz-r,0,Math.PI*.5],
        [x-hx+r,z+hz-r,Math.PI*.5,Math.PI],
        [x-hx+r,z-hz+r,Math.PI,Math.PI*1.5]
      ],points=[];
    for(var corner=0;corner<corners.length;corner++){
      var c=corners[corner];
      for(var segment=0;segment<steps;segment++){
        var angle=c[2]+(c[3]-c[2])*segment/steps;
        points.push([c[0]+Math.cos(angle)*r,c[1]+Math.sin(angle)*r]);
      }
    }
    return points;
  }
  function beveledBox(x,y,z,sx,sy,sz,color,quality) {
    var bevel=Math.min(sx,sy,sz)*.12,radius=Math.min(sx,sz)*.18,
      segments=quality==='baixa'?2:quality==='ultra'?4:3,
      lower=roundedFootprint(x,z,sx-bevel*1.4,sz-bevel*1.4,radius-bevel,segments),
      body=roundedFootprint(x,z,sx,sz,radius,segments),
      upper=roundedFootprint(x,z,sx-bevel*1.4,sz-bevel*1.4,radius-bevel,segments),
      bottomY=y,lowerY=y+bevel,upperY=y+sy-bevel,topY=y+sy,
      count=body.length;
    function connect(a,ya,b,yb,direction) {
      for(var n=0;n<count;n++){
        var next=(n+1)%count,
          p0=[a[n][0],ya,a[n][1]],p1=[a[next][0],ya,a[next][1]],
          p2=[b[next][0],yb,b[next][1]],p3=[b[n][0],yb,b[n][1]],
          middleX=(p0[0]+p1[0]+p2[0]+p3[0])*.25-x,
          middleZ=(p0[2]+p1[2]+p2[2]+p3[2])*.25-z,
          hint=[middleX,direction,middleZ],shade=.96,
          sideColor=[color[0]*shade,color[1]*shade,color[2]*shade,color[3]];
        triangleFacing(p0,p1,p2,sideColor,hint);
        triangleFacing(p0,p2,p3,sideColor,hint);
      }
    }
    for(var i=0;i<count;i++)upper[i]=lower[i].slice();
    connect(lower,bottomY,body,lowerY,-1);
    connect(body,lowerY,body,upperY,0);
    connect(body,upperY,upper,topY,1);
    var bottom=[x,bottomY,z],top=[x,topY,z];
    for(i=0;i<count;i++){
      var next=(i+1)%count,
        bottomA=[lower[i][0],bottomY,lower[i][1]],
        bottomB=[lower[next][0],bottomY,lower[next][1]],
        topA=[upper[i][0],topY,upper[i][1]],
        topB=[upper[next][0],topY,upper[next][1]];
      triangleFacing(bottom,bottomB,bottomA,rgba('#847b6b',.78),[0,-1,0]);
      triangleFacing(top,topA,topB,color,[0,1,0]);
    }
  }
  function cone(x,y,z,r,h,color,sides,wind) {
    var n=sides||7, tip=[x,y+h,z], ring=[];
    for(var i=0;i<n;i++){var a=i*6.2831853/n;ring.push([x+Math.cos(a)*r,y,z+Math.sin(a)*r]);}
    for(i=0;i<n;i++) triangle(tip,ring[i],ring[(i+1)%n],
      rgba(color,.86+(i%3)*.07,wind ? .88 : 0));
    for(i=0;i<n;i++) triangle([x,y,z],ring[(i+1)%n],ring[i],rgba('#654c35'));
  }
  function cylinder(x,y,z,r,h,color,sides) {
    var n=sides||7, a=[],b=[];
    for(var i=0;i<n;i++){var t=i*6.2831853/n;a.push([x+Math.cos(t)*r,y,z+Math.sin(t)*r]);b.push([a[i][0],y+h,a[i][2]]);}
    for(i=0;i<n;i++){var j=(i+1)%n;quad(a[i],a[j],b[j],b[i],rgba(color,.85+(i%3)*.08));}
    var top=rgba(color,1.15);
    for(i=1;i<n-1;i++) triangle(b[0],b[i],b[i+1],top);
  }
  function rockLobe(x,y,z,rx,ry,rz,seed,color,quality) {
    var sides=quality==='baixa'?6:quality==='ultra'?12:9,
      ringCount=quality==='baixa'?2:quality==='ultra'?4:3,
      rotation=(seed%6283)*.001, rings=[];
    function variation(ring,side) {
      var value=Math.sin(seed*.000173+ring*17.371+side*41.917)*43758.5453;
      return value-Math.floor(value);
    }
    for(var ring=0;ring<ringCount;ring++){
      var level=(ring+1)/(ringCount+1),radius=Math.sin(level*Math.PI)*.72+.28,points=[];
      for(var side=0;side<sides;side++){
        var angle=rotation+side*Math.PI*2/sides,
          uneven=.84+variation(ring,side)*.30,
          leanX=(variation(ring+3,side)-.5)*rx*.16,
          leanZ=(variation(ring+7,side)-.5)*rz*.16;
        points.push([x+Math.cos(angle)*rx*radius*uneven+leanX,
          y+ry*level,z+Math.sin(angle)*rz*radius*uneven+leanZ]);
      }
      rings.push(points);
    }
    var bottom=[x,y+.015,z],
      top=[x+(variation(11,2)-.5)*rx*.18,y+ry,z+(variation(13,4)-.5)*rz*.18];
    for(side=0;side<sides;side++){
      var next=(side+1)%sides,baseA=rings[0][side],baseB=rings[0][next],
        shade=.82+variation(19,side)*.22;
      triangleFacing(bottom,baseB,baseA,rgba(color,shade),[0,-1,0]);
      for(ring=0;ring<ringCount-1;ring++){
        var lowerA=rings[ring][side],lowerB=rings[ring][next],
          upperA=rings[ring+1][side],upperB=rings[ring+1][next],
          middle=[(lowerA[0]+lowerB[0]+upperA[0]+upperB[0])*.25-x,0,
            (lowerA[2]+lowerB[2]+upperA[2]+upperB[2])*.25-z],
          facetShade=.84+variation(ring+23,side)*.24;
        triangleFacing(lowerA,lowerB,upperB,rgba(color,facetShade),middle);
        triangleFacing(lowerA,upperB,upperA,rgba(color,facetShade),middle);
      }
      var rimA=rings[ringCount-1][side],rimB=rings[ringCount-1][next],
        crownShade=.94+variation(31,side)*.12;
      triangleFacing(rimA,rimB,top,rgba(color,crownShade),[top[0]-x,.7,top[2]-z]);
    }
  }
  function rock(x,y,z,seed,quality) {
    var scale=.90+(seed%7)*.035,base=seed>>>0;
    rockLobe(x-.12,y,z+.04,.42*scale,.34*scale,.36*scale,base,'#888f8a',quality);
    rockLobe(x+.19,y+.015,z-.04,.31*scale,.28*scale,.29*scale,base+71,'#a7afa8',quality);
  }
  function ellipsoid(x,y,z,rx,ry,rz,color,segments,rings,wind) {
    var around=segments||7,levels=rings||4,top=[x,y+ry,z],bottom=[x,y-ry,z],previous=[],next=[];
    var windEmission=wind ? .88 : 0;
    function normal(point) {
      var nx=(point[0]-x)/(rx*rx),ny=(point[1]-y)/(ry*ry),nz=(point[2]-z)/(rz*rz),
        length=Math.hypot(nx,ny,nz)||1;
      return [nx/length,ny/length,nz/length];
    }
    for(var ring=1;ring<levels;ring++){
      var latitude=Math.PI*ring/levels;
      next=[];
      for(var side=0;side<around;side++){
        var longitude=side*Math.PI*2/around;
        next.push([x+Math.sin(latitude)*Math.cos(longitude)*rx,
          y+Math.cos(latitude)*ry,z+Math.sin(latitude)*Math.sin(longitude)*rz]);
      }
      if(ring===1){
        for(side=0;side<around;side++)smoothTriangle(top,next[side],next[(side+1)%around],
          rgba(color,.93+(side%3)*.045,windEmission),normal(top),normal(next[side]),
          normal(next[(side+1)%around]));
      }else{
        for(side=0;side<around;side++){
          var following=(side+1)%around,light=.91+((side+ring)%4)*.035;
          smoothTriangle(previous[side],next[side],next[following],rgba(color,light,windEmission),
            normal(previous[side]),normal(next[side]),normal(next[following]));
          smoothTriangle(previous[side],next[following],previous[following],rgba(color,light,windEmission),
            normal(previous[side]),normal(next[following]),normal(previous[following]));
        }
      }
      previous=next;
    }
    for(side=0;side<around;side++)smoothTriangle(previous[side],bottom,previous[(side+1)%around],
      rgba(color,.86+(side%3)*.045,windEmission),normal(previous[side]),normal(bottom),
      normal(previous[(side+1)%around]));
  }
  function contactShadow(x,y,z,rx,rz) {
    var quality=Game.settings&&Game.settings.quality||'alta',
      segments=quality==='baixa'?8:quality==='ultra'?16:12,
      cx=x+.16,cz=z+.22,shadowY=y+.035,
      innerColor=rgba('#121711',1,.18),middleColor=rgba('#121711',1,.095),
      outerColor=rgba('#121711',1,.035),
      center=[cx,shadowY,cz],inner=[],outer=[],before=mesh.length;
    function shadowTriangle(a,b,c,color) {
      triangle(a,b,c,color,null,null,null,-3);
    }
    for(var n=0;n<segments;n++){
      var angle=n*Math.PI*2/segments;
      inner.push([cx+Math.cos(angle)*rx*.58,shadowY,cz+Math.sin(angle)*rz*.58]);
      outer.push([cx+Math.cos(angle)*rx,shadowY,cz+Math.sin(angle)*rz]);
    }
    for(n=0;n<segments;n++){
      var next=(n+1)%segments;
      shadowTriangle(center,inner[next],inner[n],innerColor);
      if(quality!=='baixa'){
        var farA=[cx+Math.cos(n*Math.PI*2/segments)*rx*1.34,shadowY,
            cz+Math.sin(n*Math.PI*2/segments)*rz*1.34],
          farB=[cx+Math.cos(next*Math.PI*2/segments)*rx*1.34,shadowY,
            cz+Math.sin(next*Math.PI*2/segments)*rz*1.34];
        shadowTriangle(inner[n],inner[next],outer[next],middleColor);
        shadowTriangle(inner[n],outer[next],outer[n],middleColor);
        shadowTriangle(outer[n],outer[next],farB,outerColor);
        shadowTriangle(outer[n],farB,farA,outerColor);
      }
    }
    sceneContactShadowVertices+=(mesh.length-before)/FLOATS;
    sceneContactShadowObjects++;
  }
  function tree(x,y,z,id,seed) {
    var palm=id==='n_palmeira'||id==='palmeira', pine=id==='n_pinheiro'||id==='pinheiro',
      ipe=id==='ipe'||id==='n_ipe';
    seed=seed>>>0;
    seed=Math.imul(seed^(seed>>>16),0x7feb352d)>>>0;
    seed=Math.imul(seed^(seed>>>15),0x846ca68b)>>>0;
    seed=(seed^(seed>>>16))>>>0;
    var variationA=(seed>>>4)%13,variationB=(seed>>>11)%17,
      h=1.04+variationA*.057,crown=ipe?'#e77aa8':palm?'#47a65b':pine?'#397b51':
        seed%13===0?'#b5a65a':['#63a950','#5b9a4c','#75aa58','#4f9147'][variationB%4],
      trunkRadius=.085+((seed>>>18)%5)*.009,
      profile=palm?'palm':pine?'pine':ipe?'ipe':
        ['rounded','upright','spreading'][(seed>>>21)%3];
    sceneTreeProfiles[profile]=(sceneTreeProfiles[profile]||0)+1;
    cylinder(x,y,z,trunkRadius,h*.50,
      (seed>>>25)%3===0?'#896344':'#80583a',6);
    if(palm) {
      var palmYaw=(seed%6283)*.001,
        fronds=Game.settings&&Game.settings.quality==='baixa'?6:8,
        frondLength=.61+(variationB%6)*.035;
      cone(x,y+h*.40,z,.23,h*.39,'#806443',6);
      for(var a=0;a<fronds;a++){
        var ang=palmYaw+a*Math.PI*2/fronds,dx=Math.cos(ang),dz=Math.sin(ang),
          bend=.56+((seed>>>(a%16))%5)*.035;
        triangle([x,y+h*.72,z],[x+dx*frondLength,y+h*.60,z+dz*frondLength],
          [x+dx*bend,y+h*.77,z+dz*bend],rgba(crown,.9+(a%3)*.1,.88));
      }
    } else if(pine) {
      var pineScale=.90+(variationB%7)*.035;
      cone(x,y+h*.30,z,.66*pineScale,h*.53,'#315e43',7,true);
      cone(x,y+h*.57,z,.48*pineScale,h*.48,'#397e50',7,true);
      cone(x,y+h*.80,z,.30*pineScale,h*.39,'#50a55b',7,true);
    } else if(ipe) {
      ellipsoid(x,y+h*.70,z,.57,.43,.52,'#e98bb3',10,6,true);
      ellipsoid(x-.28,y+h*.91,z+.10,.34,.29,.35,'#f4b5cd',8,5,true);
      ellipsoid(x+.30,y+h*.88,z-.10,.34,.28,.34,'#d96899',8,5,true);
      for(var blossom=0;blossom<5;blossom++){
        var bx=x+Math.cos(blossom*1.256)*.37,bz=z+Math.sin(blossom*1.256)*.31;
        ellipsoid(bx,y+h*.72,bz,.075,.075,.075,'#fff0d1',5,3,false);
      }
    } else {
      var segments=Game.settings&&Game.settings.quality==='baixa'?6:
        Game.settings&&Game.settings.quality==='ultra'?14:10,
        crownX=x+(((seed>>>5)%9)-4)*.055,crownZ=z+(((seed>>>9)%9)-4)*.045,
        crownWidth=.47+((seed>>>13)%7)*.035,crownDepth=.41+((seed>>>16)%7)*.03,
        crownHeight=profile==='upright'?.51:profile==='spreading'?.37:.44,
        lobeCount=Game.settings&&Game.settings.quality==='baixa'?1:
          Game.settings&&Game.settings.quality==='ultra'?3:2,
        lobeYaw=(seed%6283)*.001;
      ellipsoid(crownX,y+h*.70,crownZ,crownWidth,crownHeight,crownDepth,crown,segments,
        segments===6?4:segments===14?7:6,true);
      for(var lobe=0;lobe<lobeCount;lobe++){
        var angle=lobeYaw+lobe*Math.PI*2/lobeCount,
          spread=.37+((seed>>>(lobe*3+6))%6)*.035,
          lobeX=crownX+Math.cos(angle)*crownWidth*spread,
          lobeZ=crownZ+Math.sin(angle)*crownDepth*spread,
          lobeScale=.53+((seed>>>(lobe*4+12))%6)*.045,
          lobeY=y+h*(.84+((seed>>>(lobe*5+19))%4)*.025),
          lobeColor=lobe===0?'#a7ce61':crown;
        ellipsoid(lobeX,lobeY,lobeZ,crownWidth*lobeScale,
          crownHeight*(.63+((seed>>>(lobe*3+15))%4)*.045),
          crownDepth*lobeScale,lobeColor,segments,
          segments===6?4:segments===14?6:5,true);
      }
    }
  }
  function roofGable(x,y,z,width,depth,rise,color) {
    var x0=x-width/2,x1=x+width/2,z0=z-depth/2,z1=z+depth/2,
      e0=[x0,y,z0],e1=[x1,y,z0],e2=[x1,y,z1],e3=[x0,y,z1],
      r0=[x0,y+rise,z],r1=[x1,y+rise,z];
    quad(e0,e1,r1,r0,rgba(color,1.08));
    quad(e3,r0,r1,e2,rgba(color,.78));
    triangle(e0,e3,r0,rgba(color,.92));
    triangle(e1,r1,e2,rgba(color,.68));
    quad(e0,e3,e2,e1,rgba(color,.76));
  }
  function roofHip(x,y,z,width,depth,rise,color) {
    var x0=x-width/2,x1=x+width/2,z0=z-depth/2,z1=z+depth/2,
      inset=Math.min(width,depth)*.22,r0=[x-width/2+inset,y+rise,z],
      r1=[x+width/2-inset,y+rise,z];
    triangle([x0,y,z0],[x1,y,z0],r1,rgba(color,1.08));
    triangle([x0,y,z0],r1,r0,rgba(color,1.08));
    triangle([x0,y,z1],r0,r1,rgba(color,.82));
    triangle([x0,y,z1],r1,[x1,y,z1],rgba(color,.82));
    triangle([x0,y,z0],[x0,y,z1],r0,rgba(color,.94));
    triangle([x1,y,z0],r1,[x1,y,z1],rgba(color,.70));
  }
  function roofPyramid(x,y,z,width,depth,rise,color) {
    var x0=x-width/2,x1=x+width/2,z0=z-depth/2,z1=z+depth/2,tip=[x,y+rise,z];
    triangle([x0,y,z0],[x1,y,z0],tip,rgba(color,1.08));
    triangle([x1,y,z0],[x1,y,z1],tip,rgba(color,.86));
    triangle([x1,y,z1],[x0,y,z1],tip,rgba(color,.72));
    triangle([x0,y,z1],[x0,y,z0],tip,rgba(color,.95));
  }
  function roofFlat(x,y,z,width,depth,color) {
    var lip=.11;
    var quality=Game.settings&&Game.settings.quality||'alta';
    beveledBox(x,y,z,width,.12,depth,rgba(color,1.05),quality);
    beveledBox(x,y+.08,z-depth/2+lip/2,width,.20,lip,rgba(color,.83),quality);
    beveledBox(x,y+.08,z+depth/2-lip/2,width,.20,lip,rgba(color,.73),quality);
    beveledBox(x-width/2+lip/2,y+.08,z,lip,.20,depth,rgba(color,.91),quality);
    beveledBox(x+width/2-lip/2,y+.08,z,lip,.20,depth,rgba(color,.79),quality);
  }
  function buildingWindows(x,y,z,width,height,depth,rows,columns,glass,quality) {
    if(!columns)return;
    rows=Math.max(1,Math.min(4,rows));
    columns=Math.max(1,Math.min(5,columns));
    var windowColor=glass?'#9bdce7':'#82c9d4',row,col,
      winW=Math.min(.24,width/(columns*2.2)),winH=Math.min(.20,height/(rows*2.6));
    for(row=0;row<rows;row++)for(col=0;col<columns;col++){
      var wx=x-width*.36+(columns===1?0:col*width*.72/(columns-1)),
        wy=y+height*(row+.52)/(rows+.15),frameColor=glass?'#d3e0df':'#eee4d1';
      beveledBox(wx,wy,z-depth/2-.016,winW,winH,.052,rgba(frameColor,.92),quality);
      beveledBox(wx,wy+.025,z-depth/2-.047,winW*.78,winH*.76,.025,
        rgba(windowColor,.92,.10),quality);
      if(quality!=='baixa'){
        beveledBox(wx,wy,z+depth/2+.016,winW,winH,.052,rgba(frameColor,.88),quality);
        beveledBox(wx,wy+.025,z+depth/2+.047,winW*.78,winH*.76,.025,
          rgba(windowColor,.90,.09),quality);
      }
    }
  }
  function fieldBeds(x,y,z,quality,level) {
    var rows=quality==='baixa'?Math.min(4,2+(level||1)):Math.min(5,2+(level||1)),
      plants=quality==='baixa'?3:5,r,c,spacing=1.30/Math.max(1,rows-1),
      crops=['#6fc853','#d96c45','#8cbb49','#559b50','#d7b94e'];
    for(r=0;r<rows;r++){
      var rz=z-.65+r*spacing,cropColor=crops[r%crops.length];
      cube(x,y+.025,rz,1.66,.035,.22,rgba('#624b32',.9));
      cube(x,y+.055,rz,1.52,.045,.15,rgba(r%2?'#9d744a':'#ad8050',.96));
      for(c=0;c<plants;c++){
        var px=x-.56+c*(1.12/Math.max(1,plants-1)),
          plantSeed=(r*19+c*11+(level||1)*7)>>>0,
          height=.13+((plantSeed>>>2)%5)*.012;
        cylinder(px,y+.075,rz,.022,height*.72,
          r%3===1?'#367a3c':'#4c9142',5);
        ellipsoid(px,y+.075+height,rz,.065+(r%2)*.008,height*.47,
          .062,cropColor,5,3,false);
        if(r%3===1&&c%2===0)
          ellipsoid(px+.035,y+.11+height*.48,rz-.035,.027,.027,.027,
            '#db5843',5,3,false);
      }
    }
  }
  function producerModel(x,y,z,id,level,quality) {
    var n;
    if(id==='horta'){
      cube(x,y,z,1.92,.08,1.92,rgba('#92734f'));
      var edgeY=y+.09,edgeColor=rgba('#c5a46d',.92);
      cube(x,edgeY,z-.91,1.90,.045,.055,edgeColor);
      cube(x,edgeY,z+.91,1.90,.045,.055,edgeColor);
      cube(x-.92,edgeY,z,.055,.045,1.78,edgeColor);
      cube(x+.92,edgeY,z,.055,.045,1.78,edgeColor);
      fieldBeds(x,y+.08,z,quality,level);
    } else if(id==='pomar'){
      beveledBox(x,y,z,1.95,.06,1.95,rgba('#668e4d'),quality);
      var count=level>=3?9:level>=2?8:4;
      for(n=0;n<count;n++){
        var tx=x+((n%3)-1)*.51,tz=z+(Math.floor(n/3)-1)*.50,
          mulchY=y+.035,treeSeed=(n*13+level*7)>>>0;
        ellipsoid(tx,mulchY,tz,.27,.025,.24,n%2?'#8a6844':'#9a7448',8,3,false);
        tree(tx,y+.04,tz,'arvore',treeSeed);
        if(n%2===0){
          var fruitY=y+.04+1.15+((treeSeed%5)*.105)*.70,
            fruitColor=n%4===0?'#e7b847':n%3===0?'#dc6547':'#bf5848';
          ellipsoid(tx+.22,fruitY,tz-.08,.055,.06,.055,fruitColor,5,3,false);
        }
      }
    } else if(id==='galinheiro'){
      cube(x,y,z,1.85,.07,1.85,rgba('#c7b582'));
      cube(x,y+.08,z,.72,.45,.62,rgba('#bd7546'));
      roofGable(x,y+.53,z,.84,.74,.34,'#7d4c38');
      cube(x,y+.19,z-.33,.16,.27,.035,rgba('#47352c'));
      for(n=0;n<8;n++){
        var cx=x+((n%4)-1.5)*.30,cz=z+.38+Math.floor(n/4)*.26;
        ellipsoid(cx,y+.10,cz,.09,.07,.09,n%3?'#eee8d7':'#b57e4c',6,3,false);
      }
      for(n=-1;n<=1;n++){
        cube(x+n*.63,y+.37,z+.79,.045,.68,.045,rgba('#dfd5bd'));
        cube(x+.79,y+.37,z+n*.63,.045,.68,.045,rgba('#dfd5bd'));
      }
    } else if(id==='viveiro'||id==='estufa'){
      cube(x,y,z,1.90,.05,1.72,rgba('#76583b'));
      fieldBeds(x,y+.06,z,quality,level);
      var posts=[[-.82,-.73],[.82,-.73],[-.82,.73],[.82,.73],[0,-.73],[0,.73]];
      for(n=0;n<posts.length;n++)cylinder(x+posts[n][0],y+.05,z+posts[n][1],.035,
        id==='viveiro'?1.10:1.24,'#657b72',5);
      roofGable(x,y+1.15,z,1.82,1.62,.42,id==='viveiro'?'#93c9bb':'#a6d9d1');
      cube(x,y+.66,z-.77,1.76,.76,.025,rgba('#a7d8df',.70));
    } else if(id==='apiario'){
      cube(x,y,z,1.90,.05,1.90,rgba('#71924b'));
      for(n=0;n<(level>=3?5:level===2?4:3);n++){
        var hx=x+((n%3)-1)*.48,hz=z+(Math.floor(n/3)-.45)*.58;
        cube(hx,y+.10,hz,.30,.18,.30,rgba('#f0d16c'));
        cube(hx,y+.29,hz,.30,.18,.30,rgba('#ebe8d9'));
        cube(hx,y+.48,hz,.30,.14,.30,rgba('#d8b449'));
        cube(hx,y+.10,hz-.16,.07,.06,.035,rgba('#4e4234'));
      }
    } else if(id==='coleta'){
      cube(x,y,z,1.85,.06,1.82,rgba('#aaa89b'));
      var bins=['#3985c5','#d8564b','#59a56b','#e0b843'];
      for(n=0;n<4;n++){
        var bx=x-.48+n*.32;
        cube(bx,y+.35,z-.14,.25,.64,.38,rgba(bins[n]));
        cube(bx,y+.69,z-.14,.27,.07,.40,rgba('#e7e4d8'));
      }
      cube(x,y+.91,z+.31,1.42,.10,.78,rgba('#718a70'));
    } else if(id==='feira'){
      for(n=0;n<(level>=3?4:level===2?3:2);n++){
        var sx=x+((n%2)-.5)*.84,sz=z+(Math.floor(n/2)-.5)*.72;
        for(var corner=-1;corner<=1;corner+=2){
          cylinder(sx+corner*.27,y,sz-.25,.025,.92,'#806044',5);
          cylinder(sx+corner*.27,y,sz+.25,.025,.92,'#806044',5);
        }
        cube(sx,y+.35,sz-.36,.55,.28,.20,rgba('#a87442'));
        cube(sx,y+.96,sz,.68,.10,.70,rgba(n%2?'#d45b48':'#4b9b6f'));
      }
    } else if(id==='solar'){
      cube(x,y,z,1.92,.05,1.92,rgba('#a5a193'));
      for(n=0;n<(level>=2?6:4);n++){
        var px=x+((n%2)-.5)*.72,pz=z+(Math.floor(n/2)-1)*.39;
        cylinder(px,y+.05,pz,.025,.40,'#738084',5);
        cube(px,y+.39,pz,.62,.055,.33,rgba('#275883'));
        cube(px,y+.42,pz-.08,.56,.012,.012,rgba('#90c4e4'));
        cube(px,y+.42,pz+.08,.56,.012,.012,rgba('#90c4e4'));
      }
    } else if(id==='poco'){
      cylinder(x,y,z,.48,.22,'#9c9280',10);
      cylinder(x,y+.22,z,.34,.08,'#548caa',10);
      for(n=-1;n<=1;n+=2)cylinder(x+n*.34,y+.28,z,.035,.82,'#79583a',6);
      cube(x,y+1.10,z,.86,.08,.10,rgba('#6f5438'));
      cylinder(x,y+.48,z,.025,.34,'#5b5142',5);
    } else return false;
    return true;
  }
  function decorativeModel(x,y,z,id,quality) {
    if(id==='ipe') {
      tree(x,y,z,'ipe',(Math.round(x*31+z*17)+17)>>>0);
    } else if(id==='parquinho') {
      beveledBox(x,y,z,1.72,.10,1.72,rgba('#8a704d'),quality);
      for(var post=-1;post<=1;post+=2){
        cube(x+post*.43,y+.42,z-.38,.075,.78,.075,rgba('#d15b4e'));
        cube(x+post*.43,y+.42,z+.38,.075,.78,.075,rgba('#4386b5'));
      }
      cube(x,y+.78,z-.38,1.02,.10,.10,rgba('#e3b94e'));
      cube(x,y+.98,z-.38,.88,.10,.72,rgba('#5a9d70'));
      quad([x-.38,y+.09,z-.78],[x+.38,y+.09,z-.78],
        [x+.12,y+.72,z-.56],[x-.12,y+.72,z-.56],rgba('#5b9fc4'));
      for(var rung=0;rung<4;rung++)
        cube(x-.24,y+.18+rung*.14,z+.39,.34,.035,.035,rgba('#e5dfc8'));
    } else if(id==='mural') {
      beveledBox(x,y,z,.10,1.03,1.38,rgba('#b3976c'),quality);
      beveledBox(x-.075,y+.18,z,.07,.60,1.10,rgba('#3f8c82'),quality);
      cube(x-.12,y+.60,z-.23,.045,.20,.34,rgba('#efc554'));
      ellipsoid(x-.13,y+.48,z+.20,.055,.10,.10,'#df6d56',6,3,false);
      cube(x-.12,y+.31,z+.02,.04,.09,.68,rgba('#e9e0c7'));
    } else if(id==='estatua') {
      beveledBox(x,y,z,.82,.14,.82,rgba('#9b8d78'),quality);
      beveledBox(x,y+.14,z,.56,.37,.56,rgba('#c6b99f'),quality);
      ellipsoid(x,y+.78,z,.24,.29,.22,'#d8c9ac',8,5,false);
      ellipsoid(x,y+1.20,z,.27,.25,.24,'#e0d3b9',8,5,false);
      cylinder(x,y+.32,z,.035,.78,'#d4c6aa',5);
    } else if(id==='catavento') {
      cylinder(x,y,z,.06,1.26,'#796044',7);
      var hubY=y+1.14,hub=[x,hubY,z-.055];
      cylinder(x,hubY,z-.08,.10,.13,'#d8b34e',7);
      for(var blade=0;blade<4;blade++){
        var angle=blade*Math.PI*.5,dx=Math.cos(angle),dy=Math.sin(angle),
          px=-dy*.085,py=dx*.085,inner=.10,outer=.44,bladeZ=z-.12;
        quad([x+dx*inner+px,hubY+dy*inner+py,bladeZ],
          [x+dx*outer+px*.48,hubY+dy*outer+py*.48,bladeZ],
          [x+dx*outer-px*.48,hubY+dy*outer-py*.48,bladeZ],
          [x+dx*inner-px,hubY+dy*inner-py,bladeZ],
          rgba(blade%2?'#e2b74b':'#d96b55'));
      }
    } else if(id==='coreto') {
      beveledBox(x,y,z,1.68,.13,1.68,rgba('#a98454'),quality);
      for(var sideX=-1;sideX<=1;sideX+=2)for(var sideZ=-1;sideZ<=1;sideZ+=2)
        beveledBox(x+sideX*.62,y+.13,z+sideZ*.62,.09,1.05,.09,
          rgba(sideX===sideZ?'#e7dfc9':'#d5c7aa'),quality);
      roofPyramid(x,y+1.17,z,1.88,1.88,.55,'#b95745');
      beveledBox(x,y+1.15,z,1.98,.10,1.98,rgba('#704b39'),quality);
    } else return false;
    return true;
  }
  function bridgeAxis(i,j) {
    var alongI=roadAt(i-1,j)||roadAt(i+1,j),
      alongJ=roadAt(i,j-1)||roadAt(i,j+1);
    return alongI&&alongJ?'mixed':alongI?'i':alongJ?'j':'isolated';
  }
  function bridgeModel(i,j,x,y,z,quality) {
    var axis=bridgeAxis(i,j),alongI=axis==='i'||axis==='mixed';
    sceneBridgeAxes[axis]++;
    beveledBox(x,y+.10,z,TILE*.84,.18,TILE*.84,rgba('#98754c'),quality);
    for(var plank=-1;plank<=1;plank++){
      cube(x+(alongI?0:plank*.54),y+.20,z+(alongI?plank*.54:0),
        TILE*(alongI?.78:.16),.06,TILE*(alongI?.16:.78),
        rgba(plank===0?'#d2ae75':'#c6a26c'));
    }
  }
  function building(i,j,o) {
    var it=DATA.BY_ID[o.id]; if(!it)return;
    var quality=Game.settings&&Game.settings.quality||'alta';
    var x=tileX(i),z=tileZ(j),y=surfaceHeight(i,j);
    sceneModelProfiles[o.id]=it.draw&&it.draw.p||it.kind;
    if(it.kind!=='road'&&it.kind!=='terrain'){
      var isNatural=it.kind==='natural'||it.kind==='decor',
        shadowRadiusX=isNatural ? .70 : o.id==='hq' ? 1.13 : it.kind==='house' ? .91 : .84,
        shadowRadiusZ=isNatural ? .62 : o.id==='hq' ? 1.02 : it.kind==='house' ? .76 : .70;
      contactShadow(x,y,z,shadowRadiusX,shadowRadiusZ);
    }
    if(it.kind==='natural'||it.kind==='decor') {
      if(o.id.indexOf('arvore')>=0||o.id.indexOf('pinheiro')>=0||o.id.indexOf('palmeira')>=0||
          o.id==='ipe'||o.id==='n_ipe'||o.id==='n_arvore'||o.id==='n_pinheiro'||o.id==='n_palmeira') tree(x,y,z,o.id,(i*73+j*31+7)>>>0);
      else if(o.id.indexOf('pedra')>=0) {
        rock(x,y,z,(i*374761393+j*668265263)>>>0,quality);
      }
      else if(o.id==='flores'||o.id==='n_flores') {
        for(var f=0;f<5;f++){
          var fx=x+((f%3)-1)*.29,fz=z+(Math.floor(f/3)-.5)*.36;
          cylinder(fx,y,fz,.025,.16,'#398944',5);
          ellipsoid(fx,y+.19,fz,.075,.07,.075,f%2?'#f5c4e7':'#f9df66',6,3,false);
        }
      }
      else if(o.id==='n_arbusto'||o.id==='cerca') {
        if(o.id==='cerca')cube(x,y,z,.94,.48,.78,rgba('#4f974e'));
        else {
          ellipsoid(x,y+.23,z,.46,.28,.40,'#4f974e',quality==='baixa'?6:9,4,false);
          ellipsoid(x-.23,y+.27,z+.08,.30,.23,.28,'#71b85a',quality==='baixa'?6:8,4,false);
          ellipsoid(x+.22,y+.28,z-.08,.29,.22,.29,'#5da952',quality==='baixa'?6:8,4,false);
        }
      }
      else if(o.id==='poste'||o.id==='lamp') { cylinder(x,y,z,.075,1.48,'#555b57',7);cube(x,y+1.44,z,.34,.10,.28,rgba('#f9d76d',1.1,0.8)); }
      else if(o.id==='banco_praca') { cube(x,y+.38,z,.82,.13,.34,rgba('#a17a4c'));cube(x,y+.17,z,.73,.10,.28,rgba('#67482f')); }
      else if(o.id==='praca') { tileQuad(i,j,y+.025,rgba('#c2bd9d',1)); }
      else if(o.id==='fonte') { cylinder(x,y,z,.42,.30,'#a7c2ca',10);cylinder(x,y+.3,z,.25,.10,'#56a7ca',10); }
      else if(decorativeModel(x,y,z,o.id,quality))sceneModelProfiles[o.id]=it.draw&&it.draw.p||it.kind;
      else {sceneGenericFallbackCount++;cube(x,y,z,.65,.34,.56,rgba('#75ad56'));}
      return;
    }
    if(it.kind==='road') {
      if(o.id==='ponte')bridgeModel(i,j,x,y,z,quality);
      else {
        var xRoad=(i>0&&World.isRoad(World.w.obj[j*W+i-1]))||(i<W-1&&World.isRoad(World.w.obj[j*W+i+1]));
        var zRoad=(j>0&&World.isRoad(World.w.obj[(j-1)*W+i]))||(j<H-1&&World.isRoad(World.w.obj[(j+1)*W+i]));
        var roadColor=o.id==='rua'?rgba('#b8b4a3'):rgba('#987b57');
        if(xRoad&&zRoad)tileQuad(i,j,y+.055,roadColor);
        else roadQuad(i,j,y+.055,TILE*.48,xRoad||!zRoad,roadColor);
      }
      return;
    }
    var level=o.lv||1,draw=it.draw||{},profile=draw.p||'box';
    if(producerModel(x,y,z,o.id,level,quality))return;
    sceneModelProfiles[o.id]=profile+(draw.roof?':'+draw.roof:'');
    var isHouse=it.kind==='house',wide=!!draw.wide,
      width=isHouse?(o.id==='sobrado'?1.62:1.35):wide?1.88:1.48,
      depth=isHouse?(o.id==='sobrado'?1.42:1.20):wide?1.50:1.24,
      floors=isHouse?(o.id==='sobrado'?2+Math.min(level-1,2):1+Math.min(level-1,1)):1,
      height=isHouse?(o.id==='sobrado'?1.18:.95)*floors:
        Math.max(.78,Math.min(1.95,(draw.h||18)/18*.95))+Math.min(level-1,4)*.10;
    if(o.id==='hq'){width=1.78;depth=1.58;height=1.72;floors=2;}
    if(o.id==='tecnologia'){width=1.48;depth=1.24;height=Math.max(1.55,height);}
    var wall=draw.wall||(isHouse?'#e4d2b4':it.kind==='hq'?'#e4d9bd':'#d9d4c8'),
      roofColor=draw.roofC==='brand'?(Game.s&&Game.s.project.color||'#3f8d71'):
        draw.roofC||(isHouse?'#94554a':o.id==='hq'?'#3f8d71':'#536f68'),
      baseY=y+.12,roofY=baseY+height;
    sceneModernFacadeCount++;
    beveledBox(x,y,z,width+.16,.17,depth+.16,rgba('#82745f',.9),quality);
    beveledBox(x,baseY,z,width,height,depth,rgba(wall,1),quality);
    var windowRows=Math.max(1,Math.min(4,floors)),
      windowCols=draw.win===undefined?(isHouse?(o.id==='sobrado'?3:2):3):draw.win;
    buildingWindows(x,baseY,z,width,height,depth,windowRows,windowCols,draw.glass,quality);
    beveledBox(x,baseY+Math.min(.28,height*.24),z-depth/2-.045,
      isHouse ? .20 : .24,Math.min(.49,height*.42),.09,rgba(o.id==='hq'?'#537f70':'#72533c'),quality);
    if(draw.roof!=='flat'){
      beveledBox(x,roofY-.075,z,width+.22,.09,depth+.22,
        rgba(roofColor,.82),quality);
    }
    if(draw.roof==='flat'||(isHouse&&level>1&&o.id==='casa')){
      roofFlat(x,roofY,z,width+.06,depth+.06,roofColor);
    }else if(draw.roof==='pyramid'||o.id==='hq'){
      roofPyramid(x,roofY,z,width+.12,depth+.12,isHouse ? .38 : .34,roofColor);
    }else if(draw.roof==='hip'||(isHouse&&level>1)){
      roofHip(x,roofY,z,width+.12,depth+.12,isHouse ? .36 : .32,roofColor);
    }else{
      roofGable(x,roofY,z,width+.14,depth+.14,isHouse ? .46 : .32,roofColor);
    }
    if(o.id==='hq'){
      for(var column=-1;column<=1;column+=2)
        cube(x+column*.59,baseY+.42,z-depth/2-.075,.10,.84,.12,rgba('#f5ecdc'));
      cube(x,roofY+.12,z,.42,.18,.32,rgba(Game.s&&Game.s.project.color||'#e6c65d'));
      cylinder(x,roofY+.28,z,.035,.36,Game.s&&Game.s.project.color||'#d7bd72',5);
    }
    if(o.id==='saude'){
      cube(x,baseY+height*.74,z-depth/2-.065,.42,.11,.08,rgba('#d94747'));
      cube(x,baseY+height*.74,z-depth/2-.070,.11,.32,.09,rgba('#d94747'));
    }
    if(o.id==='escola')cube(x,baseY+.10,z-depth/2-.055,width*.70,.09,.06,rgba('#5877c8'));
    if(o.id==='creche'){
      var stripeColors=['#dc6251','#e5b84c','#58a975','#5489c2'];
      for(var stripe=0;stripe<stripeColors.length;stripe++)
        cube(x-width*.34+stripe*width*.22,baseY+.10,z-depth/2-.06,width*.20,.12,.06,
          rgba(stripeColors[stripe]));
    }
    if(draw.awning||it.kind==='shop'){
      var awningColor=o.id==='loja'?'#4682a0':o.id==='entrega'?'#e3ad42':'#ce654d';
      cube(x,baseY+height*.43,z-depth/2-.12,width*.78,.12,.28,rgba(awningColor));
      for(var awningStripe=0;awningStripe<4;awningStripe++)
        cube(x-width*.30+awningStripe*width*.20,baseY+height*.43,z-depth/2-.27,
          width*.10,.13,.035,rgba(awningStripe%2?'#f7edcf':'#fff9e9'));
    }
    if(draw.chimney||o.id==='armazem'||o.id==='triagem')
      cube(x+width*.31,roofY+.18,z-.22,.18,.42,.18,
        rgba(o.id==='armazem'?'#8c7b69':'#8b6651'));
    if(o.id==='tecnologia')
      cube(x,baseY+height*.17,z-depth/2-.07,width*.68,.09,.08,rgba('#3f87a3'));
    var educationSigns={
      'escola-tecnica':'#c56d48','extensao-rural':'#4c854c','instituto-agro':'#398c62',
      'oficina-maker':'#657a94','faculdade-comunitaria':'#4b78b7',
      'universidade-regional':'#a85e42'
    };
    if(educationSigns[o.id]){
      cube(x,baseY+height*.68,z-depth/2-.075,width*.34,.14,.07,rgba(educationSigns[o.id]));
      if(o.id==='universidade-regional'){
        for(var col=-1;col<=1;col++)
          cube(x+col*width*.27,baseY+.39,z-depth/2-.08,.075,.68,.09,rgba('#f2eadc'));
      }
    }
    var expansionSigns={
      capril:'#9b7955','queijaria':'#d49b44',conservas:'#bb6949',
      'mercado-agro':'#6f9f56','cooperativa-regional':'#477e5c',
      'mercado-alimentos':'#5d9362','banca-artesanal':'#9a6548','armazem-frio':'#6395a8',
      'posto-seguranca':'#466c9b','terminal-rural':'#c47b3d'
    };
    if(expansionSigns[o.id]){
      cube(x,baseY+height*.68,z-depth/2-.078,width*.42,.16,.075,rgba(expansionSigns[o.id]));
      if(o.id==='capril'){
        cube(x-width*.28,baseY+.18,z-depth*.20,.28,.18,.26,rgba('#bd9c66'));
        cube(x-width*.03,baseY+.18,z-depth*.20,.28,.18,.26,rgba('#d2b778'));
      }else if(o.id==='queijaria'||o.id==='conservas'){
        var productColor=o.id==='queijaria'?'#f2c64f':'#df8651';
        for(var productMark=-1;productMark<=1;productMark++)
          cube(x+productMark*.22,baseY+.24,z-depth/2-.09,.13,.20,.07,rgba(productColor));
      }
    }
    if(level>=4){
      var levelTrim=level>=5?'#e4b84f':'#61a9bd';
      cube(x,baseY+height*.52,z-depth/2-.061,width*.72,.055,.045,rgba(levelTrim));
      if(level>=5)cube(x+width*.34,roofY+.055,z,.16,.11,.14,rgba('#f0d47a'));
    }
    if(o.id==='sobrado'&&quality!=='baixa'){
      for(var balcony=-1;balcony<=1;balcony+=2){
        cube(x+balcony*.40,baseY+.68,z-depth/2-.10,.29,.08,.16,rgba('#d9d0c1'));
        cube(x+balcony*.40,baseY+.80,z-depth/2-.16,.29,.025,.025,rgba('#ece6d9'));
      }
    }
    if(isHouse&&level>=4){
      var solarPanels=level>=5?3:2;
      for(var panelIndex=0;panelIndex<solarPanels;panelIndex++)
        cube(x-width*.24+panelIndex*.20,roofY+.055,z-depth*.20,.17,.035,.15,rgba('#376c88'));
    }
  }

  function visibleTiles() {
    var focus=Render.worldToTileF(Render.cam.x,Render.cam.y);
    var radius=Math.ceil((camera.halfWidth+camera.halfHeight)/TILE+4);
    var ci=Math.round(focus.i),cj=Math.round(focus.j);
    var bounds={
      i0:Math.max(0,ci-radius),i1:Math.min(W-1,ci+radius),
      j0:Math.max(0,cj-radius),j1:Math.min(H-1,cj+radius)
    };
    bounds.key=bounds.i0+':'+bounds.i1+':'+bounds.j0+':'+bounds.j1;
    return bounds;
  }
  function buildScene(bounds) {
    sceneBounds=bounds;
    var quality=Game.settings&&Game.settings.quality||'alta';
    mesh=[];terrainMesh=[];objectMesh=[];
    sceneTileCount=0;sceneTerrainKinds={};sceneObjectKinds={};sceneTreeProfiles={};
    sceneModelObjectKinds={};sceneModelProfiles={};sceneModelVerticesById={};sceneTallModelCount=0;
    sceneModernFacadeCount=0;sceneSmoothVertexCount=0;
    sceneModelObjectCount=0;sceneContactShadowVertices=0;sceneContactShadowObjects=0;
    sceneWindVertexCount=0;
    roadSegmentCount=0;roadNodeCount=0;sceneBridgeAxes={i:0,j:0,mixed:0,isolated:0};
    sceneGenericFallbackCount=0;coastWallVertices=0;
    mesh=terrainMesh;
    for(var j=bounds.j0;j<=bounds.j1;j++)for(var i=bounds.i0;i<=bounds.i1;i++){
      var k=j*W+i,t=World.w.ter[k],x=tileX(i),z=tileZ(j);
      sceneTileCount++;
      sceneTerrainKinds[t]=(sceneTerrainKinds[t]||0)+1;
      var a=[x-TILE/2,cornerHeight(i,j,0,0),z-TILE/2],
        b=[x+TILE/2,cornerHeight(i,j,1,0),z-TILE/2],
        c=[x+TILE/2,cornerHeight(i,j,1,1),z+TILE/2],
        d=[x-TILE/2,cornerHeight(i,j,0,1),z+TILE/2];
      var color=terrainColor(i,j,t);
      if(t===DATA.T.AGUA){a[1]=b[1]=c[1]=d[1]=0;}
      if(t===DATA.T.AGUA) quad(a,d,c,b,color);
      else terrainQuad(a,b,c,d,color,t);
      var o=World.w.obj[k];
      if(o){
        sceneObjectKinds[o.id]=(sceneObjectKinds[o.id]||0)+1;
        if(o.id==='estrada'||o.id==='rua'){
          var width=(o.id==='rua'?.60:.56)*TILE,surface=o.id==='rua'?7:6;
          roadNode(x,z,surfaceHeight(i,j)+.020,width,surface);
          if(i<W-1&&roadAt(i+1,j))roadStrip(x,z,surfaceHeight(i,j)+.012,x+TILE,z,surfaceHeight(i+1,j)+.012,width,surface);
          if(j<H-1&&roadAt(i,j+1))roadStrip(x,z,surfaceHeight(i,j)+.012,x,z+TILE,surfaceHeight(i,j+1)+.012,width,surface);
        }else{
          sceneModelObjectCount++;
          var objectType=DATA.BY_ID[o.id],kind=objectType&&objectType.kind;
          sceneModelObjectKinds[kind||'unknown']=(sceneModelObjectKinds[kind||'unknown']||0)+1;
          var tallTree=o.id.indexOf('arvore')>=0||o.id.indexOf('pinheiro')>=0||
            o.id.indexOf('palmeira')>=0||o.id==='ipe'||o.id==='n_ipe';
          var tallStructure=kind&&kind!=='natural'&&kind!=='decor'&&kind!=='road'&&kind!=='terrain';
          if(tallTree||tallStructure)sceneTallModelCount++;
          mesh=objectMesh;
          var modelVertexStart=objectMesh.length;
          building(i,j,o);
          sceneModelVerticesById[o.id]=(sceneModelVerticesById[o.id]||0)+
            (objectMesh.length-modelVertexStart)/FLOATS;
          mesh=terrainMesh;
        }
      }
    }
    mesh=terrainMesh;
    var shoreColor=rgba('#78bcae',.94,.99),beachColor=rgba('#d9cda6',.96);
    var shoreWidth=TILE*.16,half=TILE*.5;
    var shoreStart=terrainMesh.length;
    for(j=bounds.j0;j<=bounds.j1;j++)for(i=bounds.i0;i<=bounds.i1;i++){
      if(World.w.ter[j*W+i]===DATA.T.AGUA)continue;
      x=tileX(i);z=tileZ(j);
      var west=i>0&&World.w.ter[j*W+i-1]===DATA.T.AGUA;
      var east=i<W-1&&World.w.ter[j*W+i+1]===DATA.T.AGUA;
      var north=j>0&&World.w.ter[(j-1)*W+i]===DATA.T.AGUA;
      var south=j<H-1&&World.w.ter[(j+1)*W+i]===DATA.T.AGUA;
      var topY=surfaceHeight(i,j)+.02,seaY=.024,
        westTop0=cornerHeight(i,j,0,0)+.02,westTop1=cornerHeight(i,j,0,1)+.02,
        eastTop0=cornerHeight(i,j,1,0)+.02,eastTop1=cornerHeight(i,j,1,1)+.02,
        northTop0=cornerHeight(i,j,0,0)+.02,northTop1=cornerHeight(i,j,1,0)+.02,
        southTop0=cornerHeight(i,j,0,1)+.02,southTop1=cornerHeight(i,j,1,1)+.02,
        cliff=rgba(DATA.TERRAIN[World.w.ter[j*W+i]].color,.62);
      if(west){
        quad([x-half,topY,z-half],[x-half+shoreWidth,topY,z-half],
          [x-half+shoreWidth,topY,z+half],[x-half,topY,z+half],beachColor);
        foamQuad([x-half,seaY,z-half],[x-half+shoreWidth,seaY,z-half],
          [x-half+shoreWidth,seaY,z+half],[x-half,seaY,z+half],shoreColor);
        quad([x-half,westTop0,z-half],[x-half,seaY,z-half],
          [x-half,seaY,z+half],[x-half,westTop1,z+half],cliff);
        coastWallVertices+=6;
      }
      if(east){
        quad([x+half-shoreWidth,topY,z-half],[x+half,topY,z-half],
          [x+half,topY,z+half],[x+half-shoreWidth,topY,z+half],beachColor);
        foamQuad([x+half-shoreWidth,seaY,z-half],[x+half,seaY,z-half],
          [x+half,seaY,z+half],[x+half-shoreWidth,seaY,z+half],shoreColor);
        quad([x+half,eastTop0,z-half],[x+half,eastTop1,z+half],
          [x+half,seaY,z+half],[x+half,seaY,z-half],cliff);
        coastWallVertices+=6;
      }
      if(north){
        quad([x-half,topY,z-half],[x+half,topY,z-half],
          [x+half,topY,z-half+shoreWidth],[x-half,topY,z-half+shoreWidth],beachColor);
        foamQuad([x-half,seaY,z-half],[x+half,seaY,z-half],
          [x+half,seaY,z-half+shoreWidth],[x-half,seaY,z-half+shoreWidth],shoreColor);
        quad([x-half,northTop0,z-half],[x+half,northTop1,z-half],
          [x+half,seaY,z-half],[x-half,seaY,z-half],cliff);
        coastWallVertices+=6;
      }
      if(south){
        quad([x-half,topY,z+half-shoreWidth],[x+half,topY,z+half-shoreWidth],
          [x+half,topY,z+half],[x-half,topY,z+half],beachColor);
        foamQuad([x-half,seaY,z+half-shoreWidth],[x+half,seaY,z+half-shoreWidth],
          [x+half,seaY,z+half],[x-half,seaY,z+half],shoreColor);
        quad([x-half,southTop0,z+half],[x-half,seaY,z+half],
          [x+half,seaY,z+half],[x+half,southTop1,z+half],cliff);
        coastWallVertices+=6;
      }
    }
    shoreCount=(terrainMesh.length-shoreStart)/FLOATS;
    mesh=[];
    terrainCount=terrainMesh.length/FLOATS;
    var data=new Float32Array(terrainMesh.length+objectMesh.length);
    data.set(terrainMesh,0);data.set(objectMesh,terrainMesh.length);
    objectMeshCount=objectMesh.length/FLOATS;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    terrainMesh.length=0;objectMesh.length=0;mesh=[];
    mapVersion=World.w.mapVersion;sceneMapVersion=mapVersion;sceneKey=bounds.key;
    sceneQuality=quality;
  }

  function mul(a,b) {
    var out=new Float32Array(16);
    for(var c=0;c<4;c++)for(var r=0;r<4;r++)
      out[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
    return out;
  }
  function lookAt(eye,target) {
    var zx=eye[0]-target[0],zy=eye[1]-target[1],zz=eye[2]-target[2],l=Math.hypot(zx,zy,zz)||1;zx/=l;zy/=l;zz/=l;
    var xx=zz,xy=0,xz=-zx;l=Math.hypot(xx,xz)||1;xx/=l;xz/=l;
    var yx=zy*xz,yy=zz*xx-zx*xz,yz=-zy*xx;
    var matrix=new Float32Array([
      xx,yx,zx,0, xy,yy,zy,0, xz,yz,zz,0,
      -(xx*eye[0]+xy*eye[1]+xz*eye[2]),
      -(yx*eye[0]+yy*eye[1]+yz*eye[2]),
      -(zx*eye[0]+zy*eye[1]+zz*eye[2]),1
    ]);
    camera.right=[xx,xy,xz];camera.up=[yx,yy,yz];camera.forward=[-zx,-zy,-zz];
    return matrix;
  }
  function orthographic(halfWidth,halfHeight,near,far) {
    var lr=1/(2*halfWidth),tb=1/(2*halfHeight),nf=1/(far-near);
    return new Float32Array([
      lr*2,0,0,0, 0,tb*2,0,0, 0,0,-2*nf,0, 0,0,-(far+near)*nf,1
    ]);
  }
  function updateCamera() {
    var rc=Render.cam, targetTile=Render.worldToTileF(rc.x,rc.y);
    var ti=targetTile.i,tj=targetTile.j;
    var target=[tileX(ti),surfaceHeight(ti,tj),tileZ(tj)];
    var distance=cameraDistance(),elevation=CAMERA_ELEVATION,ce=Math.cos(elevation);
    var eye=[target[0]+Math.sin(yaw)*distance*ce,target[1]+Math.sin(elevation)*distance,
      target[2]+Math.cos(yaw)*distance*ce];
    var pixelsPerUnit=ISO_EDGE_PIXELS*Math.SQRT2/TILE*Math.max(.1,rc.z)*dpr;
    camera.target=target;camera.eye=eye;
    camera.halfWidth=cv.width/(2*pixelsPerUnit);
    camera.halfHeight=cv.height/(2*pixelsPerUnit);
    camera.vp=mul(orthographic(camera.halfWidth,camera.halfHeight,.1,520),
      lookAt(eye,target));
  }
  function attribs(targetBuffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER,targetBuffer);
    gl.enableVertexAttribArray(loc.position);gl.enableVertexAttribArray(loc.normal);gl.enableVertexAttribArray(loc.color);
    gl.enableVertexAttribArray(loc.uv);gl.enableVertexAttribArray(loc.surface);
    gl.vertexAttribPointer(loc.position,3,gl.FLOAT,false,FLOATS*4,0);
    gl.vertexAttribPointer(loc.normal,3,gl.FLOAT,false,FLOATS*4,3*4);
    gl.vertexAttribPointer(loc.color,4,gl.FLOAT,false,FLOATS*4,6*4);
    gl.vertexAttribPointer(loc.uv,2,gl.FLOAT,false,FLOATS*4,10*4);
    gl.vertexAttribPointer(loc.surface,1,gl.FLOAT,false,FLOATS*4,12*4);
  }
  function updateTerrainAtlas() {
    if (!gl || typeof Tex === 'undefined') return false;
    var key = Tex.currentPack() + ':' + (Game.settings && Game.settings.quality || 'alta');
    if (terrainAtlas && terrainAtlasKey === key) return true;
    Tex.init();
    var names = ['grama','campo','seca','areia','terra','pedra'];
    var quality=Game.settings&&Game.settings.quality||'alta';
    var maxSize=gl.getParameter(gl.MAX_TEXTURE_SIZE);
    var maxCell=Math.floor(maxSize/2);
    var cell=quality==='baixa'?256:quality==='ultra'?2048:1024;
    while(cell>maxCell)cell/=2;
    if(cell<64)return false;
    var atlas = document.createElement('canvas');
    atlas.width = cell*2; atlas.height = cell*2;
    var context = atlas.getContext('2d');
    if(!context)return false;
    names.push('estrada','cobble');
    for (var n = 0; n < names.length; n++) {
      var image = Tex.tex[names[n]];
      if (!image || image.complete === false || (image.naturalWidth === 0 && image.width === 0)) return false;
      context.drawImage(image,(n%2)*cell,(3-Math.floor(n/2))*cell/2,cell,cell/2);
    }
    if (!terrainAtlas) terrainAtlas = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, terrainAtlas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    atlas.width = atlas.height = 0;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    terrainMipmaps=true;
    var anisotropyExtension=gl.getExtension('EXT_texture_filter_anisotropic')||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic')||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    if(anisotropyExtension){
      var maxAnisotropy=gl.getParameter(anisotropyExtension.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      terrainAnisotropy=isFinite(maxAnisotropy)?Math.max(1,Math.min(4,maxAnisotropy)):1;
      gl.texParameterf(gl.TEXTURE_2D,anisotropyExtension.TEXTURE_MAX_ANISOTROPY_EXT,
        terrainAnisotropy);
    }else terrainAnisotropy=1;
    terrainAtlasKey = key;
    return true;
  }
  function localSpriteScale(i,j,y) {
    var x=tileX(i),z=tileZ(j),h=TILE*.5,points=[
      project(x-h,y,z-h),project(x+h,y,z-h),project(x+h,y,z+h),project(x-h,y,z+h)
    ],min=Infinity,max=-Infinity;
    for(var n=0;n<points.length;n++){
      if(!points[n])return 0;
      min=Math.min(min,points[n].x);max=Math.max(max,points[n].x);
    }
    return (max-min)/64;
  }
  function drawSpriteShadows(items) {
    if(Game.settings&&Game.settings.quality==='baixa')return;
    fx.save();fx.globalAlpha=.3;fx.fillStyle='#000';fx.beginPath();
    for(var n=0;n<items.length;n++){
      var item=items[n],shapes=item.object&&item.spr.shadow;
      if(!shapes||!shapes.length)continue;
      var i=item.i,j=item.j,y=ground(i,j)+.012,cx=tileX(i),cz=tileZ(j),
        center=project(cx,y,cz),alongI=project(cx+TILE,y,cz),alongJ=project(cx,y,cz+TILE);
      if(!center||!alongI||!alongJ)continue;
      var ix=alongI.x-center.x,iy=alongI.y-center.y,jx=alongJ.x-center.x,jy=alongJ.y-center.y;
      function point(dx,dy) {
        var di=dx/64+dy/32,dj=dy/32-dx/64;
        return [center.x+ix*di+jx*dj,center.y+iy*di+jy*dj];
      }
      for(var s=0;s<shapes.length;s++){
        var shape=shapes[s],q;
        if(shape.e){
          for(var a=0;a<=12;a++){
            var angle=a/12*Math.PI*2,ellipsePoint=point(shape.x+Math.cos(angle)*shape.rx,
              shape.y+Math.sin(angle)*shape.ry);
            if(a===0)fx.moveTo(ellipsePoint[0],ellipsePoint[1]);
            else fx.lineTo(ellipsePoint[0],ellipsePoint[1]);
          }
          fx.closePath();
        }else if(shape.p&&shape.p.length>=6){
          for(q=0;q<shape.p.length;q+=2){
            var polyPoint=point(shape.p[q],shape.p[q+1]);
            if(q===0)fx.moveTo(polyPoint[0],polyPoint[1]);else fx.lineTo(polyPoint[0],polyPoint[1]);
          }
          fx.closePath();
        }
      }
    }
    fx.fill('nonzero');
    fx.restore();
  }
  function drawWorldSprites(dt) {
    if(!fx)return;
    var items=[],i,j,k,o,spr,p,y,scale,kind,n,spriteTime=Render.time();
    spriteObjectKinds={};spriteObjectsDrawn=0;
    modelObjectKinds={};modelObjectsDrawn=sceneModelObjectCount;
    for(kind in sceneModelObjectKinds)modelObjectKinds[kind]=sceneModelObjectKinds[kind];
    residentSpritesDrawn=0;vehicleSpritesDrawn=0;
    var view=Render.size(),cam=Render.cam,zoom=Math.max(.1,cam.z),
      worldView={x0:cam.x-view.w/(2*zoom),x1:cam.x+view.w/(2*zoom),
        y0:cam.y-view.h/(2*zoom),y1:cam.y+view.h/(2*zoom)};
    fx.save();
    fx.setTransform(dpr*zoom,0,0,dpr*zoom,
      (view.w/2-cam.x*zoom)*dpr,(view.h/2-cam.y*zoom)*dpr);
    if(typeof Fx!=='undefined'&&Fx.drawWorld)Fx.drawWorld(fx,worldView,zoom);
    fx.restore();
    if(typeof People!=='undefined'&&People.list&&People.worldPosition&&People.sprite){
      var people=People.list();
      for(n=0;n<people.length;n++){
        var person=people[n],position=People.worldPosition(person);
        var personI=Math.round(position.i),personJ=Math.round(position.j);
        p=project(tileX(position.i),surfaceHeight(position.i,position.j),tileZ(position.j));
        scale=localSpriteScale(position.i,position.j,surfaceHeight(position.i,position.j));
        spr=People.sprite(person,spriteTime);
        if(!p||scale<=0||!spr||!spr.c)continue;
        items.push({p:p,scale:scale,spr:spr,person:true,vehicle:!!person.veh});
      }
    }
    items.sort(function(a,b){return b.p.z-a.p.z;});
    fx.save();fx.imageSmoothingEnabled=true;
    var turn=yaw-Math.PI/4;
    for(n=0;n<items.length;n++){
      var item=items[n],q=item.p,s=item.spr,zScale=item.scale;
      if(q.x+s.w*zScale<0||q.x-s.w*zScale>fxCanvas.width||
        q.y-s.h*zScale>fxCanvas.height||q.y+s.h*zScale<0)continue;
      fx.save();fx.translate(q.x,q.y);fx.rotate(turn);fx.scale(zScale,zScale);
      fx.drawImage(s.c,-s.ox,-s.oy,s.w,s.h);
      if(s.anim)Sprites.drawAnim(fx,s,0,0,spriteTime,item.k);
      fx.restore();
      if(item.person){
        if(item.vehicle)vehicleSpritesDrawn++;else residentSpritesDrawn++;
      }
    }
    fx.restore();
    fx.save();
    fx.setTransform(dpr*zoom,0,0,dpr*zoom,
      (view.w/2-cam.x*zoom)*dpr,(view.h/2-cam.y*zoom)*dpr);
    if(typeof Fx!=='undefined'&&Fx.drawSky)Fx.drawSky(fx,worldView,zoom,spriteTime);
    fx.restore();
    fx.save();
    fx.setTransform(dpr*zoom,0,0,dpr*zoom,
      (view.w/2-cam.x*zoom)*dpr,(view.h/2-cam.y*zoom)*dpr);
    mapIndicatorsDrawn=Render.drawMapIndicators?
      Render.drawMapIndicators(fx,Render.visibleRange(130)):{badges:0,alerts:0};
    fx.restore();
    projectedMarksDrawn=drawProjectedMarks();
    if(typeof People!=='undefined'&&People.drawSpeech){
      fx.save();
      fx.setTransform(dpr*zoom,0,0,dpr*zoom,
        (view.w/2-cam.x*zoom)*dpr,(view.h/2-cam.y*zoom)*dpr);
      speechBubblesDrawn=People.drawSpeech(fx)||0;
      fx.restore();
    }else speechBubblesDrawn=0;
    worldFloatsDrawn=Render.drawWorldFloats?Render.drawWorldFloats(fx,dt)||0:0;
    fx.save();
    fx.setTransform(1,0,0,1,0,0);
    if(typeof Fx!=='undefined'&&Fx.drawScreen)Fx.drawScreen(fx,view.w,view.h,dpr,spriteTime);
    fx.restore();
  }
  function drawProjectedMarks() {
    var ui=Game.ui,stats={paths:0,selected:false,hover:false,preview:false,
      farmPlanning:{active:false,waterBonus:false,waterSources:0,wellSources:0,links:0},
      farmPreview:null};
    if(!ui)return stats;
    function diamond(i,j,r,fill,stroke,width,dash){
      var x=tileX(i),z=tileZ(j),
        corners=[project(x-r,cornerHeight(i,j,0,0),z-r),project(x+r,cornerHeight(i,j,1,0),z-r),
          project(x+r,cornerHeight(i,j,1,1),z+r),project(x-r,cornerHeight(i,j,0,1),z+r)];
      if(corners.some(function(point){return !point;}))return false;
      fx.beginPath();fx.moveTo(corners[0].x,corners[0].y);
      for(var c=1;c<corners.length;c++)fx.lineTo(corners[c].x,corners[c].y);
      fx.closePath();
      if(fill){fx.fillStyle=fill;fx.fill();}
      if(stroke){
        fx.lineWidth=width*dpr;fx.strokeStyle=stroke;
        if(dash)fx.setLineDash(dash.map(function(length){return length*dpr;}));
        fx.stroke();if(dash)fx.setLineDash([]);
      }
      return true;
    }
    function outline(k,color){
      if(k<0||k>=World.w.N)return false;
      var i=World.iOf(k),j=World.jOf(k),x=tileX(i),z=tileZ(j),r=TILE*.49,
        corners=[project(x-r,cornerHeight(i,j,0,0),z-r),project(x+r,cornerHeight(i,j,1,0),z-r),
          project(x+r,cornerHeight(i,j,1,1),z+r),project(x-r,cornerHeight(i,j,0,1),z+r)];
      if(corners.some(function(p){return !p;}))return false;
      fx.beginPath();fx.moveTo(corners[0].x,corners[0].y);
      for(var c=1;c<corners.length;c++)fx.lineTo(corners[c].x,corners[c].y);
      fx.closePath();fx.lineWidth=2.2*dpr;fx.strokeStyle=color;
      fx.shadowColor=color;fx.shadowBlur=4*dpr;fx.stroke();fx.shadowBlur=0;
      return true;
    }
    function farmBadge(k,text,color){
      if(k<0||k>=World.w.N)return false;
      var i=World.iOf(k),j=World.jOf(k),
        point=project(tileX(i),surfaceHeight(i,j)+1.55,tileZ(j));
      if(!point)return false;
      fx.save();fx.font='bold '+Math.round(11*dpr)+'px sans-serif';
      fx.textAlign='center';fx.textBaseline='middle';
      var pad=8*dpr,height=22*dpr,width=fx.measureText(text).width+pad*2,
        left=Math.round(point.x-width/2),top=Math.round(point.y-height/2);
      fx.fillStyle='rgba(18,31,35,0.92)';fx.strokeStyle=color;
      fx.lineWidth=1.4*dpr;fx.fillRect(left,top,width,height);
      fx.strokeRect(left,top,width,height);fx.fillStyle='#fff';
      fx.fillText(text,point.x,point.y);fx.restore();
      return true;
    }
    function farmPlanning(k,id,isPreview){
      var item=DATA.BY_ID[id];
      if(k<0||!item||!item.water)return null;
      var i=World.iOf(k),j=World.jOf(k),water=-1,well=-1,waterDistance=Infinity,
        wellDistance=Infinity,range=3;
      for(var dj=-range;dj<=range;dj++)for(var di=-range;di<=range;di++){
        var distance=Math.max(Math.abs(di),Math.abs(dj));
        if(!distance||!World.inside(i+di,j+dj))continue;
        var sourceK=World.idx(i+di,j+dj),source=World.w.obj[sourceK];
        if(distance<=2&&World.w.ter[sourceK]===DATA.T.AGUA&&!source&&distance<waterDistance){
          water=sourceK;waterDistance=distance;
        }
        if(source&&source.id==='poco'&&distance<wellDistance){
          well=sourceK;wellDistance=distance;
        }
      }
      var links=0;
      function link(sourceK,color){
        if(sourceK<0)return;
        var sourceI=World.iOf(sourceK),sourceJ=World.jOf(sourceK),
          from=project(tileX(i),surfaceHeight(i,j)+.04,tileZ(j)),
          to=project(tileX(sourceI),surfaceHeight(sourceI,sourceJ)+.05,
            tileZ(sourceJ));
        if(!from||!to)return;
        fx.save();fx.beginPath();fx.moveTo(from.x,from.y);fx.lineTo(to.x,to.y);
        fx.lineWidth=(isPreview?1.6:2)*dpr;fx.strokeStyle=color;
        fx.setLineDash([5*dpr,4*dpr]);fx.stroke();fx.setLineDash([]);fx.restore();
        outline(sourceK,color);links++;
      }
      link(water,'#69d9ff');
      link(well,'#74f0cf');
      var covered=!!World.w.waterB[k],roadConnected=World.connected(k),
        status=!isPreview&&typeof Sim!=='undefined'&&Sim.status?Sim.status(k):null,
        waterBonus=isPreview?covered&&roadConnected:
          !!(status&&status.bonus&&status.bonus.indexOf('Água por perto +20%')>=0),
        label=isPreview?
          (waterBonus?'PREVISÃO: ÁGUA +20%':covered?'ÁGUA OK · SEM ESTRADA':'SEM FONTE DE ÁGUA'):
          (waterBonus?'BÔNUS DE ÁGUA ATIVO +20%':
            roadConnected?'SEM FONTE DE ÁGUA':'SEM ESTRADA'),
        color=waterBonus?'#69d9ff':'#f0b45b';
      var badgeDrawn=farmBadge(k,label,color);
      return {active:true,waterBonus:waterBonus,waterCovered:covered,
        roadConnected:roadConnected,label:label,
        badgeDrawn:badgeDrawn,waterSources:water>=0?1:0,
        wellSources:well>=0?1:0,links:links};
    }
    var path=ui.linePath||[];
    for(var n=0;n<path.length;n++)if(outline(path[n].k,path[n].ok?'#79ffb2':'#ff6975'))stats.paths++;
    if(ui.selected>=0){
      var pulse=0.5+Math.sin(Render.time()*5)*0.3;
      stats.selected=diamond(World.iOf(ui.selected),World.jOf(ui.selected),TILE*.49,
        'rgba(255,220,80,'+(pulse*.35).toFixed(2)+')','rgba(255,220,80,0.95)',2);
      var selectedObject=World.w.obj[ui.selected];
      if(selectedObject){
        var selectedPlan=farmPlanning(ui.selected,selectedObject.id,false);
        if(selectedPlan)stats.farmPlanning=selectedPlan;
      }
    }
    var previewId=ui.moving>=0&&World.w.obj[ui.moving]?World.w.obj[ui.moving].id:ui.tool,
      previewType=previewId&&DATA.BY_ID[previewId];
    if(ui.hover>=0&&ui.tool&&ui.tool!=='info'&&path.length===0){
      var hi=World.iOf(ui.hover),hj=World.jOf(ui.hover),hoverColor=ui.hoverOk?
        'rgba(80,255,140,0.95)':'rgba(255,80,80,0.95)';
      if(previewType&&previewType.water)
        stats.farmPreview=farmPlanning(ui.hover,previewId,true);
      if(previewType&&previewType.kind!=='road'&&previewType.kind!=='terrain'&&previewType.kind!=='clear'){
        var hoverRadius=previewType.eff&&previewType.eff.r||previewType.beauty&&previewType.beauty.br||
          (previewType.houses?5:0);
        if(hoverRadius)diamond(hi,hj,hoverRadius*TILE,
          'rgba(255,255,255,0.10)','rgba(255,255,255,0.6)',1.5,[6,4]);
      }
      stats.hover=diamond(hi,hj,TILE*.49,ui.hoverOk?'rgba(80,255,140,0.30)':'rgba(255,80,80,0.35)',
        hoverColor,1.5)&&outline(ui.hover,ui.hoverOk?'#aaff83':'#ff7171');
    }
    if(ui.selected>=0&&ui.selected!==ui.hover){
      outline(ui.selected,'#ffc857');
      var selectedObject=World.w.obj[ui.selected],selectedType=selectedObject&&DATA.BY_ID[selectedObject.id],
        radius=selectedType&&selectedType.eff&&selectedType.eff.r||
          selectedType&&selectedType.beauty&&selectedType.beauty.br||0;
      if(radius)diamond(World.iOf(ui.selected),World.jOf(ui.selected),radius*TILE,
        'rgba(255,230,120,0.10)','rgba(255,230,120,0.72)',1.4,[6,4]);
    }
    if(ui.hover>=0&&ui.tool&&(ui.moving>=0||previewType&&previewType.draw)){
      var previewLevel=ui.moving>=0&&World.w.obj[ui.moving]?World.w.obj[ui.moving].lv:1;
      if(previewType&&previewType.draw){
        var pi=World.iOf(ui.hover),pj=World.jOf(ui.hover),
          preview=Sprites.object(previewId,previewLevel,1,Render.time(),ui.hover),
          previewPoint=project(tileX(pi),surfaceHeight(pi,pj),tileZ(pj)),
          previewScale=localSpriteScale(pi,pj,surfaceHeight(pi,pj));
        if(preview&&preview.c&&previewPoint&&previewScale>0){
          fx.save();fx.globalAlpha=0.72;
          fx.translate(previewPoint.x,previewPoint.y);fx.rotate(yaw-Math.PI/4);
          fx.scale(previewScale,previewScale);
          fx.drawImage(preview.c,-preview.ox,-preview.oy,preview.w,preview.h);
          fx.restore();
          stats.preview=true;
        }
      }
    }
    return stats;
  }
  function addOutline(k,color) {
    if(k<0||k>=World.w.N)return;
    var i=World.iOf(k),j=World.jOf(k),x=tileX(i),z=tileZ(j),y=surfaceHeight(i,j)+.10,t=.055,r=TILE*.49;
    var c=rgba(color,.96,.17);
    cubeOutline([x-r,y,z-r],[x+r,y,z-r],[x+r,y,z+r],[x-r,y,z+r],t,c);
  }
  function cubeOutline(a,b,c,d,t,color) {
    var innerA=[a[0]+t,a[1],a[2]+t],innerB=[b[0]-t,b[1],b[2]+t],
      innerC=[c[0]-t,c[1],c[2]-t],innerD=[d[0]+t,d[1],d[2]-t];
    quad(a,b,innerB,innerA,color);quad(b,c,innerC,innerB,color);quad(c,d,innerD,innerC,color);quad(d,a,innerA,innerD,color);
  }
  function drawMarks() {
    mesh=[];
    var ui=Game.ui;
    if(ui){
      var path=ui.linePath||[];
      for(var n=0;n<path.length;n++)addOutline(path[n].k,path[n].ok?'#79ffb2':'#ff6975');
      if(ui.hover>=0)addOutline(ui.hover,ui.hoverOk?'#aaff83':'#ff7171');
      if(ui.selected>=0&&ui.selected!==ui.hover)addOutline(ui.selected,'#ffc857');
    }
    var count=mesh.length/FLOATS;
    if(count){
      gl.bindBuffer(gl.ARRAY_BUFFER,markBuffer);
      if(!markArray||markArray.length<mesh.length)markArray=new Float32Array(Math.max(mesh.length,2048));for(var q=0;q<mesh.length;q++)markArray[q]=mesh[q];gl.bufferData(gl.ARRAY_BUFFER,markArray.subarray(0,mesh.length),gl.DYNAMIC_DRAW);
      attribs(markBuffer);gl.drawArrays(gl.TRIANGLES,0,count);
    }
  }
  function draw(dt) {
    if(!enabled||!gl)return;
    sceneTime+=dt;
    updateCamera();
    var bounds=visibleTiles(),quality=Game.settings&&Game.settings.quality||'alta';
    if(mapVersion!==World.w.mapVersion||sceneKey!==bounds.key||sceneQuality!==quality)buildScene(bounds);
    var s=Game.s,night=s&&Game.settings.daynight?
      (typeof Light!=='undefined'&&Light.visualDarkness?Light.visualDarkness(s.t):Render.darkness(s.t)):0;
    var solarPhase=s&&Game.settings.daynight?s.t:.5;
    var sunAngle=(solarPhase-.25)*6.2831853;
    gl.viewport(0,0,cv.width,cv.height);
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniformMatrix4fv(loc.vp,false,camera.vp);
    gl.uniform1f(loc.time,sceneTime);
    gl.uniform3f(loc.sun,Math.cos(sunAngle)*.62,Math.sin(sunAngle),Math.sin(sunAngle+1.1)*.48);
    var colorStyle=Game.settings&&Game.settings.colorStyle||'alegre',
      colorStyleValue=colorStyle==='classico'?0:colorStyle==='natural'?1:2;
    gl.uniform1f(loc.colorStyle,colorStyleValue);
    gl.uniform1f(loc.night,colorStyleValue===2?night*.56:colorStyleValue===1?night*.78:night);
    gl.uniform3f(loc.cameraPosition,camera.eye[0],camera.eye[1],camera.eye[2]);
    var hasTerrainAtlas=updateTerrainAtlas();
    gl.uniform1f(loc.useTerrainAtlas,hasTerrainAtlas?1:0);
    gl.uniform1f(loc.terrainDetail,quality==='baixa'?0:quality==='ultra'?1.15:0.82);
    gl.uniform1i(loc.terrainAtlas,0);
    if (hasTerrainAtlas) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,terrainAtlas);
    }
    attribs(buffer);
    if(terrainCount){
      gl.drawArrays(gl.TRIANGLES,0,terrainCount);
    }
    var objectOffset=terrainCount;
    if(objectMeshCount){
      gl.drawArrays(gl.TRIANGLES,objectOffset,objectMeshCount);
    }
    drawLabels(dt);
  }

  function downscale() {
    if(!enabled||dpr<=1)return false;
    pixelCap=Math.max(1,pixelCap-.2);
    resize(window.innerWidth,window.innerHeight);
    return true;
  }
  function resetScale() {
    pixelCap=1.35;
    resize(window.innerWidth,window.innerHeight);
  }
  function project(x,y,z) {
    var m=camera.vp;
    var cx=m[0]*x+m[4]*y+m[8]*z+m[12],cy=m[1]*x+m[5]*y+m[9]*z+m[13];
    var cw=m[3]*x+m[7]*y+m[11]*z+m[15];
    if(cw<=.05)return null;
    var depth=(x-camera.eye[0])*camera.forward[0]+
      (y-camera.eye[1])*camera.forward[1]+(z-camera.eye[2])*camera.forward[2];
    if(depth<=.05)return null;
    return {x:(cx/cw*.5+.5)*cv.width,y:(.5-cy/cw*.5)*cv.height,z:depth};
  }
  function tilePoint(i,j,height) {
    i=U.clamp(i,0,W-1);j=U.clamp(j,0,H-1);
    return project(tileX(i),surfaceHeight(i,j)+(height||0),tileZ(j));
  }
  function drawLabels(dt) {
    if(!fx)return;
    fx.setTransform(1,0,0,1,0,0);
    fx.clearRect(0,0,fxCanvas.width,fxCanvas.height);
    drawWorldSprites(dt);
  }
  function setEnabled(on) {
    if(on&&!init(document.getElementById('game')))return false;
    enabled=!!on;
    document.body.classList.toggle('view3d',enabled);
    if(enabled)mapVersion=-1;
    if(!enabled&&fx)fx.clearRect(0,0,fxCanvas.width,fxCanvas.height);
    return true;
  }
  function enabledNow(){return enabled;}
  function screenToTile(sx,sy) {
    if(!enabled||!camera.vp)return -1;
    var rect=cv.getBoundingClientRect();
    if(!rect.width||!rect.height)return -1;
    var nx=((sx-rect.left)/rect.width)*2-1,ny=1-((sy-rect.top)/rect.height)*2;
    var origin=[camera.eye[0]+camera.right[0]*nx*camera.halfWidth+
          camera.up[0]*ny*camera.halfHeight,
        camera.eye[1]+camera.right[1]*nx*camera.halfWidth+
        camera.up[1]*ny*camera.halfHeight,
        camera.eye[2]+camera.right[2]*nx*camera.halfWidth+
        camera.up[2]*ny*camera.halfHeight];
    var dir=camera.forward;
    if(dir[1]>=-.001)return -1;
    var dist=(0-origin[1])/dir[1],i=-1,j=-1,x=0,z=0;
    if(dist<=0)return -1;
    for(var n=0;n<8;n++){
        x=origin[0]+dir[0]*dist;z=origin[2]+dir[2]*dist;
        var height=meshHeightAt(x,z);
        if(height===null)return -1;
        var nextDist=(height-origin[1])/dir[1];
        if(nextDist<=0)return -1;
        if(Math.abs(nextDist-dist)<1e-5){dist=nextDist;break;}
        dist=nextDist;
    }
    x=origin[0]+dir[0]*dist;z=origin[2]+dir[2]*dist;
    var tileI=x/TILE+(W-1)/2,tileJ=z/TILE+(H-1)/2;
    i=Math.floor(tileI+.5);j=Math.floor(tileJ+.5);
    if(!World.inside(i,j))return -1;
    return World.idx(i,j);
  }
  function meshHeightAt(x,z) {
    var tileI=x/TILE+(W-1)/2,tileJ=z/TILE+(H-1)/2,
        i=Math.floor(tileI+.5),j=Math.floor(tileJ+.5);
    if(!World.inside(i,j)||tileI<-.5||tileJ<-.5||
        tileI>=W-.5||tileJ>=H-.5)return null;
    return terrainHeightAt(tileI,tileJ);
  }
  function tileScreenPoint(i,j) {
    if(!enabled||!camera.vp||!World.inside(i,j))return null;
    var y=World.w.ter[j*W+i]===DATA.T.AGUA?0:tileSurface(i,j),
        point=project(tileX(i),y,tileZ(j));
    if(!point)return null;
    var rect=cv.getBoundingClientRect();
    return {x:rect.left+point.x*rect.width/cv.width,y:rect.top+point.y*rect.height/cv.height};
  }
  function rotate(direction){yaw=(yaw+(direction<0?-1:1)*Math.PI/2)%(Math.PI*2);mapVersion=-1;}
  function isFailed(){return failed;}
  function getFailureReason(){return failureReason;}
  function getCapabilities(){
    if(!gl)return null;
    var attributes=gl.getContextAttributes();
    var terrainKinds={},objectKinds={},key;
    var baseCanvas=document.getElementById('game');
    var shared2DBaseVisible=!!(enabled&&baseCanvas&&
      window.getComputedStyle(baseCanvas).display!=='none'&&
      window.getComputedStyle(baseCanvas).opacity!=='0');
    var edgeX=Math.abs(Math.cos(yaw)),edgeZ=Math.abs(Math.sin(yaw));
    var centerTile=Render.worldToTileF(Render.cam.x,Render.cam.y);
    var center3d=project(tileX(centerTile.i),surfaceHeight(centerTile.i,centerTile.j),tileZ(centerTile.j));
    var center2dWorld=Render.tileCenter(centerTile.i,centerTile.j);
    var center2d=Render.worldToScreen(center2dWorld.x,center2dWorld.y);
    var alignmentError=center3d?Math.max(
      Math.abs(center3d.x/dpr-center2d.x),Math.abs(center3d.y/dpr-center2d.y)
    ):Infinity;
    var terrainAlignment={maxErrorPixels:0,maxHeight:0,minHeight:Infinity,sampledTiles:0,byTerrain:{}};
    for(var tj=sceneBounds.j0;tj<=sceneBounds.j1;tj++)for(var ti=sceneBounds.i0;ti<=sceneBounds.i1;ti++){
      var tx=tileX(ti),tz=tileZ(tj),
        terrainY=World.w.ter[tj*W+ti]===DATA.T.AGUA?0:tileSurface(ti,tj),
        terrainPoint=project(tx,terrainY,tz);
      if(!terrainPoint)continue;
      var tileCenter=Render.tileCenter(ti,tj),tileScreen=Render.worldToScreen(tileCenter.x,tileCenter.y),
        tileError=Math.hypot(terrainPoint.x/dpr-tileScreen.x,terrainPoint.y/dpr-tileScreen.y);
      terrainAlignment.maxErrorPixels=Math.max(terrainAlignment.maxErrorPixels,tileError);
      terrainAlignment.maxHeight=Math.max(terrainAlignment.maxHeight,terrainY);
      terrainAlignment.minHeight=Math.min(terrainAlignment.minHeight,terrainY);
      var terrainType=World.w.ter[tj*W+ti],terrainMetrics=terrainAlignment.byTerrain[terrainType];
      if(!terrainMetrics)terrainMetrics=terrainAlignment.byTerrain[terrainType]={maxErrorPixels:0,samples:0};
      terrainMetrics.maxErrorPixels=Math.max(terrainMetrics.maxErrorPixels,tileError);
      terrainMetrics.samples++;
      terrainAlignment.sampledTiles++;
    }
    if(!terrainAlignment.sampledTiles)terrainAlignment.minHeight=0;
    var worldScaleAlignment={maxErrorPixels:0,targetScale:Render.cam.z*dpr,sampledTiles:0};
    for(tj=sceneBounds.j0;tj<=sceneBounds.j1;tj++)for(ti=sceneBounds.i0;ti<=sceneBounds.i1;ti++){
      var spriteHeight=World.w.ter[tj*W+ti]===DATA.T.AGUA?0:tileSurface(ti,tj),
        spriteScale=localSpriteScale(ti,tj,spriteHeight);
      if(spriteScale<=0)continue;
      worldScaleAlignment.maxErrorPixels=Math.max(worldScaleAlignment.maxErrorPixels,
        Math.abs(spriteScale-worldScaleAlignment.targetScale));
      worldScaleAlignment.sampledTiles++;
    }
    var projection={
      yawRadians:yaw,elevationRadians:CAMERA_ELEVATION,orthographic:true,
      edgeSlopeX:Math.sin(CAMERA_ELEVATION)*Math.abs(Math.tan(yaw)),
      edgeSlopeZ:Math.sin(CAMERA_ELEVATION)/Math.max(0.0001,Math.abs(Math.tan(yaw))),
      edgePixelsX:ISO_EDGE_PIXELS*Math.SQRT2*Render.cam.z*edgeX,
      edgePixelsZ:ISO_EDGE_PIXELS*Math.SQRT2*Render.cam.z*edgeZ,
      targetEdgePixels:ISO_EDGE_PIXELS*Render.cam.z,
      centerAlignmentErrorPixels:alignmentError,
      terrainAlignment:terrainAlignment,
      worldScaleAlignment:worldScaleAlignment,
      spriteScaleAlignment:worldScaleAlignment
    };
    for(key in sceneTerrainKinds)terrainKinds[key]=sceneTerrainKinds[key];
    for(key in sceneObjectKinds)objectKinds[key]=sceneObjectKinds[key];
    return {
      version:gl.getParameter(gl.VERSION),
      maxTextureSize:gl.getParameter(gl.MAX_TEXTURE_SIZE),
      antialias:!!(attributes&&attributes.antialias),
      terrainTextureQuality:terrainAtlas?terrainAtlasKey:null,
      dirtRoadMaterial:'world-space-noise',
      terrainMipmaps:terrainMipmaps,
      terrainAnisotropy:terrainAnisotropy,
      terrainDetailStrength:sceneQuality==='baixa'?0:sceneQuality==='ultra'?1.15:0.82,
      colorStyle:Game.settings&&Game.settings.colorStyle||'alegre',
      sceneQuality:sceneQuality,
      worldMapVersion:World.w.mapVersion,
      sceneMapVersion:sceneMapVersion,
      sceneTileCount:sceneTileCount,
      sceneTerrainKinds:terrainKinds,
      sceneObjectKinds:objectKinds,
      sceneTreeProfiles:sceneTreeProfiles,
      sceneModelObjectKinds:sceneModelObjectKinds,
      sceneModelProfiles:sceneModelProfiles,
      sceneModelVerticesById:sceneModelVerticesById,
      sceneTallModelCount:sceneTallModelCount,
      sceneModernFacadeCount:sceneModernFacadeCount,
      sceneSmoothVertexCount:sceneSmoothVertexCount,
      sceneModelObjectCount:sceneModelObjectCount,
      modelObjectsDrawn:modelObjectsDrawn,
      modelObjectKinds:modelObjectKinds,
      spriteObjectsDrawn:spriteObjectsDrawn,
      spriteObjectKinds:spriteObjectKinds,
      residentSpritesDrawn:residentSpritesDrawn,
      vehicleSpritesDrawn:vehicleSpritesDrawn,
      shared2DBaseVisible:shared2DBaseVisible,
      sharedResidentsRendered:residentSpritesDrawn,
      sharedVehiclesRendered:vehicleSpritesDrawn,
      mapIndicatorsDrawn:mapIndicatorsDrawn,
      speechBubblesDrawn:speechBubblesDrawn,
      worldFloatsDrawn:worldFloatsDrawn,
      projectedMarksDrawn:projectedMarksDrawn,
      roadSegmentCount:roadSegmentCount,
      roadNodeCount:roadNodeCount,
      sceneBridgeAxes:sceneBridgeAxes,
      sceneGenericFallbackCount:sceneGenericFallbackCount,
      coastWallVertices:coastWallVertices,
      sceneContactShadowVertices:sceneContactShadowVertices,
      sceneContactShadowObjects:sceneContactShadowObjects,
      sceneWindVertexCount:sceneWindVertexCount,
      contactShadowsBlended:gl.isEnabled(gl.BLEND)&&
        gl.getParameter(gl.BLEND_SRC_RGB)===gl.SRC_ALPHA&&
        gl.getParameter(gl.BLEND_DST_RGB)===gl.ONE_MINUS_SRC_ALPHA,
      projection:projection,
      terrainVertices:terrainCount,
      shoreVertices:shoreCount,
      objectVertices:objectMeshCount
    };
  }
  return {init:init,resize:resize,draw:draw,setEnabled:setEnabled,enabled:enabledNow,
    screenToTile:screenToTile,tileScreenPoint:tileScreenPoint,
    tileGroundHeight:function(i,j){return World.inside(i,j)?meshHeightAt(tileX(i),tileZ(j)):null;},
    rotate:rotate,downscale:downscale,resetScale:resetScale,
    failed:isFailed,failureReason:getFailureReason,capabilities:getCapabilities};
})();
