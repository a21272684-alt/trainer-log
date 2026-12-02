// 수업 영상 압축 — 폰 안에서 720p mp4(H.264)로 변환해 용량을 줄인다.
// 실시간 재녹화가 아니라 장면을 하나씩 변환하므로 폰이 느려도 장면이 빠지지 않는다 (WebCodecs).
// 지원하지 않는 기기 · 형식이면 throw → 호출하는 쪽이 기존 방식으로 폴백한다.

const MAX_SIDE = 1280            // 긴 변 1280px (720p)
const VIDEO_BITRATE = 2_000_000  // 2Mbps ≈ 1분에 15MB

const even = n => Math.max(2, Math.round(n / 2) * 2)

/**
 * @param {Blob} file 원본 영상
 * @param {{ start?: number, end?: number, onProgress?: (ratio: number) => void }} [opts]
 * @returns {Promise<Blob>} video/mp4
 */
export async function compressVideo(file, { start, end, onProgress } = {}) {
  if (typeof VideoEncoder === 'undefined') throw new Error('이 기기는 영상 압축을 지원하지 않아요')

  // 영상을 첨부할 때만 내려받도록 나눠 불러온다 (앱 첫 로딩에 영향 없음)
  const { Input, Output, Conversion, BlobSource, BufferTarget, Mp4OutputFormat, ALL_FORMATS } = await import('mediabunny')

  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
  const conversion = await Conversion.init({
    input,
    output,
    tracks: 'primary',
    trim: start != null ? { start, end } : undefined,
    video: track => {
      const scale = Math.min(1, MAX_SIDE / Math.max(track.displayWidth, track.displayHeight))
      return {
        codec: 'avc',
        bitrate: VIDEO_BITRATE,
        width: even(track.displayWidth * scale),
        height: even(track.displayHeight * scale),
        fit: 'contain',
        frameRate: 30,
        forceTranscode: true,
      }
    },
    audio: { codec: 'aac' },
    showWarnings: false,
  })
  // 영상이나 소리가 빠진 채 만들어지면 안 되므로, 버려지는 트랙이 있으면 폴백
  if (!conversion.isValid || conversion.discardedTracks.length > 0) {
    throw new Error('이 영상 형식은 압축할 수 없어요')
  }
  if (onProgress) conversion.onProgress = p => onProgress(p)
  await conversion.execute()
  return new Blob([output.target.buffer], { type: 'video/mp4' })
}
