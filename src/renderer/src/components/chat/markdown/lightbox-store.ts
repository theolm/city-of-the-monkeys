import { create } from 'zustand'

export type LightboxImage = {
  /** Data URL (or other CSP-allowed URL) of the image to display. */
  src: string
  alt?: string
  /** Absolute path on disk, enabling "Reveal in Finder". */
  absPath?: string
}

type LightboxState = {
  image: LightboxImage | null
  open: (image: LightboxImage) => void
  close: () => void
}

export const useLightboxStore = create<LightboxState>((set) => ({
  image: null,
  open: (image) => set({ image }),
  close: () => set({ image: null })
}))
