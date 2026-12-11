/// <reference lib="dom" />
// The WebGL renderer: three programs, all GLSL ES 1.0, so WebGL 1 and 2 run
// them. The globe: a quad over the canvas that shades the sphere and the light
// around it. The dots: one point each, turned by the same maths as
// `getView` in ./scene. Markers and arcs: triangles worked out on the CPU,
// which are few.
import {
  arcPoints,
  DOT,
  getDots,
  getView,
  markerPoint,
  RADIUS,
  type RGB,
  type Settings,
} from './scene';

type GL = WebGLRenderingContext | WebGL2RenderingContext;

const GLOBE_VERTEX = `attribute vec2 a;varying vec2 p;void main(){p=a;gl_Position=vec4(a,0,1);}`;
const GLOBE_FRAGMENT = `precision highp float;varying vec2 p;
uniform float aspect,zoom,flatten,dark,opacity;uniform vec2 shift;uniform vec3 base,glow;
void main(){
vec2 u=(p-shift)/zoom;u.x*=aspect;
float d=dot(u,u)/${RADIUS * RADIUS};
float keep=1.-flatten;
if(d<1.){
float f=sqrt(1.-d);
gl_FragColor=vec4(base*(pow(f,.4)*(1.-dark)+.1)+pow(1.-f,4.)*glow,keep*opacity);
}else{
float t=sqrt(.2/((d-1.)*${RADIUS * RADIUS}));
gl_FragColor=vec4(glow,smoothstep(.5,1.,t/(t+1.))*max(keep,.01)*opacity);
}}`;
const DOT_VERTEX = `attribute vec3 position;
uniform float phi,theta,aspect,zoom,flatten,flatScale,size,dark,diffuse,brightness,weight;
uniform vec2 shift;uniform vec3 base,glow;varying vec3 color;
void main(){
vec3 v=position*${RADIUS};
float cp=cos(phi),sp=sin(phi),ct=cos(theta),st=sin(theta);
float x=cp*v.x+sp*v.z,z=cp*v.z-sp*v.x;
vec2 g=vec2(x,ct*v.y-st*z);
float depth=st*v.y+ct*z;
vec2 plane=vec2(atan(x,z),asin(clamp(position.y,-1.,1.)))*flatScale;
vec2 at=mix(g,plane,flatten);
if(flatten<.5&&depth<0.&&length(g)<${RADIUS}){gl_Position=vec4(2,2,2,1);return;}
float f=max(depth/${RADIUS},0.)*(1.-flatten)+flatten;
float s=weight*pow(f,diffuse)*brightness;
color=base*((1.-s)*pow(f,.4)*(1.-dark)+s*dark+.1)+pow(1.-f,4.)*glow;
gl_Position=vec4(at.x/aspect*zoom+shift.x,at.y*zoom+shift.y,0,1);
gl_PointSize=size;}`;
const DOT_FRAGMENT = `precision mediump float;varying vec3 color;uniform float opacity;
void main(){float d=length(gl_PointCoord*2.-1.);if(d>1.)discard;
gl_FragColor=vec4(color,(1.-smoothstep(0.,1.,d))*opacity);}`;
const SHAPE_VERTEX = `attribute vec2 a,b;attribute vec3 c;varying vec2 u;varying vec3 color;
void main(){u=b;color=c;gl_Position=vec4(a,0,1);}`;
const SHAPE_FRAGMENT = `precision mediump float;varying vec2 u;varying vec3 color;
void main(){if(dot(u,u)>1.)discard;gl_FragColor=vec4(color,1);}`;

const compile = (gl: GL, vertex: string, fragment: string) => {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
};

export interface Renderer {
  render: (settings: Settings) => void;
  destroy: () => void;
}

/**
 * Draws the globe on `gl`, or returns undefined when its shaders do not
 * build, so the caller can draw the SVG globe instead.
 */
export const glRenderer = (gl: GL): Renderer | undefined => {
  const programs = [
    compile(gl, GLOBE_VERTEX, GLOBE_FRAGMENT),
    compile(gl, DOT_VERTEX, DOT_FRAGMENT),
    compile(gl, SHAPE_VERTEX, SHAPE_FRAGMENT),
  ];
  if (programs.some((program) => !program)) return undefined;
  const [globe, dots, shapes] = programs as WebGLProgram[];
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  const dotBuffer = gl.createBuffer();
  const shapeBuffer = gl.createBuffer();
  let uploaded: ReturnType<typeof getDots> | undefined;

  const use = (program: WebGLProgram, values: Record<string, number[]>) => {
    gl.useProgram(program);
    for (const [name, value] of Object.entries(values)) {
      const at = gl.getUniformLocation(program, name);
      if (value.length === 1) gl.uniform1f(at, value[0]);
      else if (value.length === 2) gl.uniform2fv(at, value);
      else gl.uniform3fv(at, value);
    }
  };
  // Points the attributes at the bound buffer: [name, size] in order.
  const layout = (program: WebGLProgram, attributes: [string, number][]) => {
    const stride = attributes.reduce((sum, [, size]) => sum + size, 0) * 4;
    let offset = 0;
    for (const [name, size] of attributes) {
      const at = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride, offset);
      offset += size * 4;
    }
  };

  const render = (settings: Settings) => {
    const { width, height, devicePixelRatio: ratio } = settings;
    const canvas = gl.canvas;
    if (canvas.width !== width * ratio) canvas.width = width * ratio;
    if (canvas.height !== height * ratio) canvas.height = height * ratio;
    const view = getView(settings);
    const common = {
      aspect: [view.aspect],
      zoom: [view.zoom],
      shift: view.shift,
      flatten: [view.flatten],
      // As cobe: 1 draws the globe and its dots whole, 0 at half strength.
      opacity: [(1 + settings.opacity) / 2],
      dark: [settings.dark],
      base: settings.baseColor,
      glow: settings.glowColor,
    };
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    // The canvas is premultiplied: colour by alpha, alpha as it is.
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );

    use(globe, common);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    layout(globe, [['a', 2]]);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    const lattice = getDots(settings.mapSamples);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer);
    if (uploaded !== lattice) {
      gl.bufferData(gl.ARRAY_BUFFER, lattice.positions, gl.STATIC_DRAW);
      uploaded = lattice;
    }
    use(dots, {
      ...common,
      phi: [settings.phi],
      theta: [settings.theta * (1 - view.flatten)],
      flatScale: [view.flatScale],
      size: [2 * DOT * RADIUS * view.zoom * (canvas.height / 2) + 1],
      diffuse: [settings.diffuse],
      brightness: [settings.mapBrightness],
    });
    layout(dots, [['position', 3]]);
    const weight = gl.getUniformLocation(dots, 'weight');
    gl.uniform1f(weight, 1);
    gl.drawArrays(gl.POINTS, 0, lattice.land);
    if (settings.mapBaseBrightness > 0) {
      gl.uniform1f(weight, settings.mapBaseBrightness);
      gl.drawArrays(
        gl.POINTS,
        lattice.land,
        lattice.positions.length / 3 - lattice.land,
      );
    }

    const vertices = shapeVertices(settings, view.project, view.aspect);
    if (vertices.length) {
      use(shapes, {});
      gl.bindBuffer(gl.ARRAY_BUFFER, shapeBuffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array(vertices),
        gl.DYNAMIC_DRAW,
      );
      layout(shapes, [
        ['a', 2],
        ['b', 2],
        ['c', 3],
      ]);
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 7);
    }
  };

  return {
    render,
    destroy: () => {
      for (const buffer of [quad, dotBuffer, shapeBuffer])
        gl.deleteBuffer(buffer);
      for (const program of [globe, dots, shapes]) gl.deleteProgram(program);
    },
  };
};

/**
 * The arcs, then the markers, as triangles: x, y in clip space, u, v (a
 * marker's disc is u² + v² ≤ 1; 0 on an arc) and the colour, for each vertex.
 */
export const shapeVertices = (
  settings: Settings,
  project: ReturnType<typeof getView>['project'],
  aspect: number,
): number[] => {
  const out: number[] = [];
  const corner = (x: number, y: number, u: number, v: number, c: RGB) =>
    out.push(x, y, u, v, ...c);
  for (const arc of settings.arcs) {
    const color = arc.color ?? settings.arcColor;
    const half = 0.005 * settings.arcWidth * settings.scale;
    const points = arcPoints(settings, arc).map(project);
    for (let i = 1; i < points.length; i += 1) {
      const [a, b] = [points[i - 1], points[i]];
      if (!a.visible || !b.visible) continue;
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = (-(b.y - a.y) / length) * half;
      const ny = ((b.x - a.x) / length) * half;
      corner(a.x + nx, a.y + ny, 0, 0, color);
      corner(a.x - nx, a.y - ny, 0, 0, color);
      corner(b.x + nx, b.y + ny, 0, 0, color);
      corner(b.x + nx, b.y + ny, 0, 0, color);
      corner(a.x - nx, a.y - ny, 0, 0, color);
      corner(b.x - nx, b.y - ny, 0, 0, color);
    }
  }
  for (const marker of settings.markers) {
    const at = project(markerPoint(settings, marker));
    if (!at.visible) continue;
    const color = marker.color ?? settings.markerColor;
    const ry = (marker.size / 2) * settings.scale;
    const rx = ry / aspect;
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      corner(at.x + u * rx, at.y + v * ry, u, v, color);
    }
  }
  return out;
};
