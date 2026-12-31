import * as THREE from 'three';

/**
 * Memory-safe, lazy-allocated single-pass Depth-of-Field + Color Grading pipeline.
 * - Renders directly to screen (zero offscreen render target VRAM!) when both DOF and Color Grading are OFF.
 * - Skips DepthTexture allocation completely whenever DOF is OFF.
 * - Uses UnsignedByteType on mobile-safe paths to avoid Android WebGL HalfFloat framebuffer crashes.
 */
export class PostPipeline {
  private target: THREE.WebGLRenderTarget | null = null;
  private quadScene: THREE.Scene;
  private quadCam: THREE.OrthographicCamera;
  private quadGeo: THREE.PlaneGeometry;
  private quadMesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;
  private fallbackTex: THREE.DataTexture;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private dofEnabled = false;
  private gradeEnabled = true;
  private hasDepth = false;

  constructor(_renderer: THREE.WebGLRenderer, width: number, height: number, dpr: number) {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.dpr = Math.min(1.0, Math.max(0.5, dpr));

    // Tiny 1x1 dummy texture so sampler uniforms are always valid WebGL renderable textures
    this.fallbackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.fallbackTex.needsUpdate = true;

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.material = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: this.fallbackTex },
        tDepth: { value: this.fallbackTex },
        uResolution: { value: new THREE.Vector2(this.width * this.dpr, this.height * this.dpr) },
        uNear: { value: 0.3 },
        uFar: { value: 650.0 },
        uFocusDist: { value: 9.2 },
        uDofEnabled: { value: 0.0 },
        uDofStrength: { value: 0.8 },
        uGradeEnabled: { value: 1.0 },
        uExposure: { value: 0.92 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform vec2 uResolution;
        uniform float uNear;
        uniform float uFar;
        uniform float uFocusDist;
        uniform float uDofEnabled;
        uniform float uDofStrength;
        uniform float uGradeEnabled;
        uniform float uExposure;
        varying vec2 vUv;

        float linearizeDepth(float d) {
          float z = d * 2.0 - 1.0;
          return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
        }

        vec3 acesFilm(vec3 x) {
          const float a = 2.51;
          const float b = 0.03;
          const float c = 2.43;
          const float d = 0.59;
          const float e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }

        vec3 linearToSRGB(vec3 col) {
          return pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
        }

        void main() {
          vec3 col = texture2D(tDiffuse, vUv).rgb;

          // DEPTH OF FIELD: zero blur within 80 m; subtle softening on far mountain peaks only
          if (uDofEnabled > 0.5) {
            float rawDepth = texture2D(tDepth, vUv).r;
            float dist = linearizeDepth(rawDepth);
            float farBlur = smoothstep(82.0, 235.0, dist);
            float coc = clamp(farBlur * uDofStrength, 0.0, 1.0);

            if (coc > 0.03) {
              vec2 texel = 1.0 / max(uResolution, vec2(1.0));
              float radius = coc * 2.1;
              vec3 accum = col * 0.24;
              float wSum = 0.24;

              vec2 offsets[8];
              offsets[0] = vec2( 0.707,  0.707);
              offsets[1] = vec2(-0.707,  0.707);
              offsets[2] = vec2( 0.707, -0.707);
              offsets[3] = vec2(-0.707, -0.707);
              offsets[4] = vec2( 1.0,    0.0);
              offsets[5] = vec2(-1.0,    0.0);
              offsets[6] = vec2( 0.0,    1.0);
              offsets[7] = vec2( 0.0,   -1.0);

              for (int i = 0; i < 8; i++) {
                vec2 suv = clamp(vUv + offsets[i] * texel * radius * 1.4, vec2(0.002), vec2(0.998));
                float sDist = linearizeDepth(texture2D(tDepth, suv).r);
                float weight = smoothstep(75.0, 92.0, sDist);
                accum += texture2D(tDiffuse, suv).rgb * weight;
                wSum += weight;
              }
              col = mix(col, accum / wSum, coc * 0.65);
            }
          }

          col = acesFilm(col * uExposure);

          // COLOR GRADING: natural sunny mountain daylight, moderate contrast
          if (uGradeEnabled > 0.5) {
            float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            vec3 shadowTint = vec3(0.97, 0.99, 1.03);
            vec3 highlightTint = vec3(1.03, 1.01, 0.98);
            col *= mix(shadowTint, highlightTint, smoothstep(0.22, 0.80, luma));
            col = mix(col, smoothstep(vec3(0.0), vec3(1.0), col), 0.35);
            float gLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = mix(vec3(gLuma), col, 1.08);
            vec2 vig = vUv * (1.0 - vUv.yx);
            float vigFactor = pow(max(vig.x * vig.y * 16.0, 0.0), 0.08);
            col *= mix(0.93, 1.0, vigFactor);
          }

          gl_FragColor = vec4(linearToSRGB(col), 1.0);
        }
      `,
    });

    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadMesh = new THREE.Mesh(this.quadGeo, this.material);
    this.quadScene.add(this.quadMesh);
  }

  private ensureTarget(): void {
    const needsRT = this.dofEnabled || this.gradeEnabled;
    if (!needsRT) {
      this.releaseTarget();
      return;
    }

    const needsDepth = this.dofEnabled;
    const rw = Math.max(2, Math.floor(this.width * this.dpr));
    const rh = Math.max(2, Math.floor(this.height * this.dpr));

    if (
      this.target &&
      this.target.width === rw &&
      this.target.height === rh &&
      this.hasDepth === needsDepth
    ) {
      return;
    }

    this.releaseTarget();

    const rt = new THREE.WebGLRenderTarget(rw, rh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });

    if (needsDepth) {
      const depthTex = new THREE.DepthTexture(rw, rh);
      depthTex.minFilter = THREE.NearestFilter;
      depthTex.magFilter = THREE.NearestFilter;
      rt.depthTexture = depthTex;
    }

    this.target = rt;
    this.hasDepth = needsDepth;
    this.material.uniforms.tDiffuse.value = rt.texture;
    this.material.uniforms.tDepth.value = rt.depthTexture ?? this.fallbackTex;
    this.material.uniforms.uResolution.value.set(rw, rh);
  }

  private releaseTarget(): void {
    if (this.target) {
      if (this.target.depthTexture) {
        this.target.depthTexture.dispose();
        this.target.depthTexture = null;
      }
      this.target.dispose();
      this.target = null;
      this.hasDepth = false;
    }
    this.material.uniforms.tDiffuse.value = this.fallbackTex;
    this.material.uniforms.tDepth.value = this.fallbackTex;
  }

  public setSize(width: number, height: number, dpr: number): void {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.dpr = Math.min(1.0, Math.max(0.5, dpr));
    this.ensureTarget();
  }

  public setEffects(dof: boolean, colorGrading: boolean, dofStrength = 0.8): void {
    this.dofEnabled = dof;
    this.gradeEnabled = colorGrading;
    this.material.uniforms.uDofEnabled.value = dof ? 1.0 : 0.0;
    this.material.uniforms.uGradeEnabled.value = colorGrading ? 1.0 : 0.0;
    this.material.uniforms.uDofStrength.value = dofStrength;
    this.ensureTarget();
  }

  public setCameraParams(near: number, far: number, focusDist: number): void {
    this.material.uniforms.uNear.value = near;
    this.material.uniforms.uFar.value = far;
    this.material.uniforms.uFocusDist.value = focusDist;
  }

  public setExposure(exposure: number): void {
    this.material.uniforms.uExposure.value = exposure;
  }

  public render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    if (!this.dofEnabled && !this.gradeEnabled) {
      // Fast zero-overhead direct screen render (zero offscreen VRAM!)
      renderer.render(scene, camera);
      return;
    }

    this.ensureTarget();
    if (!this.target) {
      renderer.render(scene, camera);
      return;
    }

    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, camera);

    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.quadScene, this.quadCam);
  }

  public dispose(): void {
    this.releaseTarget();
    this.fallbackTex.dispose();
    this.quadGeo.dispose();
    this.material.dispose();
  }
}
