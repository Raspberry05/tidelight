// Keyboard + mouse input with clean edge detection and stage-space mouse mapping.

export interface InputMouse {
  x: number;
  y: number;
  down: boolean;
  rdown: boolean;
}

export type InputHandler = (code: string, event: KeyboardEvent) => void;

export class Input {
  keys = new Set<string>();
  pressed = new Set<string>();
  mouse: InputMouse = { x: 800, y: 450, down: false, rdown: false };
  mousePressed = false;
  mouseRPressed = false;
  private stage: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private onKeyDownCb: InputHandler | null = null;

  attach(stage: HTMLElement, canvas: HTMLCanvasElement, onKeyDown: InputHandler): void {
    this.stage = stage;
    this.canvas = canvas;
    this.onKeyDownCb = onKeyDown;

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();
      // Let browser shortcuts with meta/ctrl/alt through untouched.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!e.repeat) {
        this.keys.add(code);
        this.pressed.add(code);
        this.onKeyDownCb?.(code, e);
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.clear();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear();
    });

    const updateMouse = (e: MouseEvent) => {
      const p = this.toStage(e.clientX, e.clientY);
      this.mouse.x = p.x;
      this.mouse.y = p.y;
    };
    window.addEventListener('mousemove', (e) => {
      updateMouse(e);
    });
    window.addEventListener('mousedown', (e) => {
      updateMouse(e);
      if (e.target !== this.canvas) return;
      if (e.button === 0) {
        this.mouse.down = true;
        this.mousePressed = true;
      } else if (e.button === 2) {
        this.mouse.rdown = true;
        this.mouseRPressed = true;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.down = false;
      if (e.button === 2) this.mouse.rdown = false;
    });
    window.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
    window.addEventListener('auxclick', (e) => {
      if (e.button === 1) e.preventDefault();
    });
  }

  toStage(clientX: number, clientY: number): { x: number; y: number } {
    if (!this.stage) return { x: clientX, y: clientY };
    const r = this.stage.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / Math.max(1, r.width)) * 1600,
      y: ((clientY - r.top) / Math.max(1, r.height)) * 900,
    };
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  wasPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  /** Movement vector from WASD / arrows, normalized. */
  moveVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.SQRT2;
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  /** Clear held state and pending edges (call when modals open/close or focus lost). */
  clear(): void {
    this.keys.clear();
    this.pressed.clear();
    this.mouse.down = false;
    this.mouse.rdown = false;
    this.mousePressed = false;
    this.mouseRPressed = false;
  }

  /** Call once at the end of each game frame. */
  endFrame(): void {
    this.pressed.clear();
    this.mousePressed = false;
    this.mouseRPressed = false;
  }
}
