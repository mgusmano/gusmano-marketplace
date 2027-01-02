export type Shot = { path: string; generation: number; error?: string }

declare module 'claude-code' {
  interface PluginState {
    'sim-view': { shot: Shaped<Shot> }
  }
}
