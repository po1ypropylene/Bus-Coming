/// <reference lib="webworker" />
import { downloadFares } from '../services/fares/download'
import { download } from '../services/catalog/download'
import { downloadJointCatalog } from '../services/joint/catalog'
import { downloadVariantCatalog } from '../services/variants/catalog'
import { PROVIDERS } from '../types/transit'

let busy = false
self.onmessage = async (event: MessageEvent<{ force: boolean }>) => {
    if (busy) return
    busy = true
    await Promise.all([
        downloadFares(event.data.force, (message) => self.postMessage(message)).catch(() =>
            self.postMessage({ type: 'fareError' }),
        ),
        downloadVariantCatalog(event.data.force, (message) => self.postMessage(message)).catch(() =>
            self.postMessage({ type: 'variantsError' }),
        ),
        downloadJointCatalog(event.data.force, (message) => self.postMessage(message)).catch(() =>
            self.postMessage({ type: 'jointError' }),
        ),
        ...PROVIDERS.map(async (provider) => {
            try {
                await download(provider, event.data.force, (message) => self.postMessage(message))
            } catch (error) {
                console.error(`Catalogue download failed: ${provider}`, error)
                self.postMessage({
                    type: 'progress',
                    progress: { provider, done: 0, total: 0, state: 'error' },
                })
            }
        }),
    ])
    busy = false
    self.postMessage({ type: 'complete' })
}
