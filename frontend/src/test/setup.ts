import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost:5173',
});

Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true });
Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true });
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
Object.defineProperty(globalThis, 'HTMLElement', { value: dom.window.HTMLElement, configurable: true });
Object.defineProperty(globalThis, 'Node', { value: dom.window.Node, configurable: true });
Object.defineProperty(globalThis, 'Event', { value: dom.window.Event, configurable: true });
Object.defineProperty(globalThis, 'MessageEvent', { value: dom.window.MessageEvent, configurable: true });
Object.defineProperty(globalThis, 'KeyboardEvent', { value: dom.window.KeyboardEvent, configurable: true });
Object.defineProperty(globalThis, 'MouseEvent', { value: dom.window.MouseEvent, configurable: true });

export class MockEventSource {
  public static instances: MockEventSource[] = [];
  public static readonly CONNECTING = 0;
  public static readonly OPEN = 1;
  public static readonly CLOSED = 2;

  public readonly url: string;
  public readyState = MockEventSource.CONNECTING;
  public onopen: ((ev: Event) => void) | null = null;
  public onerror: ((ev: Event) => void) | null = null;
  private listeners = new Map<string, Set<(ev: MessageEvent<string>) => void>>();

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  public addEventListener(type: string, listener: (ev: MessageEvent<string>) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  public removeEventListener(type: string, listener: (ev: MessageEvent<string>) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  public close(): void {
    this.readyState = MockEventSource.CLOSED;
  }

  public emit(eventName: string, data: unknown): void {
    if (eventName === 'connected' && this.readyState === MockEventSource.CONNECTING) {
      this.readyState = MockEventSource.OPEN;
      this.onopen?.(new Event('open'));
    }
    const event = new MessageEvent(eventName, {
      data: typeof data === 'string' ? data : JSON.stringify(data),
    });
    for (const listener of this.listeners.get(eventName) ?? []) {
      listener(event);
    }
  }

  public static reset(): void {
    MockEventSource.instances = [];
  }
}

Object.defineProperty(globalThis, 'EventSource', {
  value: MockEventSource,
  configurable: true,
});
