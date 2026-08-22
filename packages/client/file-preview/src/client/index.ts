import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-file-preview/remote'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { resolveWorkspacePath, type SessionId } from '@deepseek-ai/dsh-client-runtime/client'
import { PreviewController } from './controller.ts'
import { PreviewSurface } from './PreviewSurface.tsx'
import type { DetailsSurfaceOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'

export const inject = ['remote', 'remote.filePreview', 'layout', 'sessions', 'workspaces', 'slots']
declare module '@deepseek-ai/cordis' {
  interface Context {
    filePreviewClient: {
      open(sessionId: import('@deepseek-ai/dsh-client-runtime/client').SessionId, path: string): Promise<void>
      controller(sessionId: import('@deepseek-ai/dsh-client-runtime/client').SessionId): PreviewController
      external(sessionId: SessionId, path: string): Promise<void>
    }
  }
}

export function apply(ctx: ClientContext): void {
  const controllers = new Map<import('@deepseek-ai/dsh-client-runtime/client').SessionId, PreviewController>()
  const controllerFor = (sessionId: import('@deepseek-ai/dsh-client-runtime/client').SessionId): PreviewController => {
    let controller = controllers.get(sessionId)
    if (controller === undefined) {
      controller = new PreviewController(
        ctx.remote.filePreview,
        sessionId,
        () => ctx.layout.openDetails(),
        path => {
          const cwd = ctx.sessions.list.getSnapshot().byId[sessionId]?.cwd
          return ctx.workspaces.openPath(resolveWorkspacePath(cwd, path))
        },
      )
      controllers.set(sessionId, controller)
    }
    return controller
  }
  ctx.reflect.provide('filePreviewClient', {
    open: (sessionId: import('@deepseek-ai/dsh-client-runtime/client').SessionId, path: string) => controllerFor(sessionId).open(path),
    controller: controllerFor,
    external: (sessionId: SessionId, path: string) => {
      const cwd = ctx.sessions.list.getSnapshot().byId[sessionId]?.cwd
      return ctx.workspaces.openPath(resolveWorkspacePath(cwd, path))
    },
  })
  // The conversation package owns the details surface declaration. Injecting
  // the contribution makes activation order independent and keeps the
  // conversation package unaware of this feature.
  ctx.slots.inject('conversation.details.surface', () => ctx.slots.register({
    name: 'conversation.details.surface',
    priority: 0,
    select: (owner: DetailsSurfaceOwnerProps) => owner.preview === null ? null : owner,
    inject: () => ({}),
    locale: 'conversation',
  }, PreviewSurface))
  ctx.effect(() => () => {
    for (const controller of controllers.values()) controller.close()
    controllers.clear()
  }, 'file-preview: controllers')
}
export { PreviewController }
