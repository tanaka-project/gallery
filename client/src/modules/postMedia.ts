import type { Post } from 'zen-bridge'
import { thumbnail } from '@/modules/preferences'

type Files = Post['files']

const videoFile = /\.(?:mp4|webm)(?:[?#]|$)/i
const zipFile = /\.zip(?:[?#]|$)/i

/** True for a file a `<video>` plays. */
export const isVideoFile = (file?: string) => videoFile.test(file ?? '')

/**
 * An ugoira: a Pixiv animation whose original is a zip of frames. Danbooru
 * renders it as a silent WebM sample, which is what Tanaka plays.
 */
export const isUgoira = (files: Files) => zipFile.test(files.full ?? '')

/** The file a post plays: its original video, or the WebM an ugoira's zip was rendered to. */
export function playableFile(files: Files) {
  if (isVideoFile(files.full)) return files.full
  if (isVideoFile(files.sample)) return files.sample
}

/**
 * The largest still picture of a post: its sample, else the original when that
 * is a picture, else its preview. A video's sample is the video itself, and an
 * ugoira's original is a zip, so neither counts.
 */
export function stillFile(files: Files) {
  const sample = isVideoFile(files.sample) ? undefined : files.sample
  const full = isVideoFile(files.full) || zipFile.test(files.full ?? '') ? undefined : files.full
  return sample || full || files.preview
}

/**
 * A still for a video or an ugoira sized for the stage and the gallery: the
 * 720px variant on Danbooru, else the board's preview.
 */
export function videoStill(post: Pick<Post, 'files'>) {
  const still = thumbnail(post, 'medium')
  return isVideoFile(still) ? post.files.preview : still
}

/** Whether a post has a picture a gallery tile can display. */
export function hasTileImage(post: Pick<Post, 'files' | 'state'>) {
  if (post.state === 'hidden' || post.state === 'banned') return false
  const { preview, sample } = post.files
  return Boolean(preview || (sample && !isVideoFile(sample)))
}
