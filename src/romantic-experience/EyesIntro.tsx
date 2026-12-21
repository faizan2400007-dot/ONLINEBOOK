import { useEffect, useRef, useState } from 'react'
import eyesVideo from './eyes.mp4'
import './eyes-intro.css'

/**
 * 👁 EYES INTRO — her eyes on a starry night, with the message underneath, before the tulips.
 * eyes.mp4 is the real footage played forward then back, so it never jumps.
 * After 13 seconds it calls onDone and the stage fades away.
 */
const SECONDS = 13
const FEATHER = 'radial-gradient(closest-side, #000 62%, transparent 100%)'

export default function EyesIntro({ onDone }: { onDone: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const done = useRef(onDone)
  done.current = onDone
  const specks = useRef(
    Array.from({ length: 14 }, () => ({
      left: `${Math.random() * 100}%`,
      width: 3,
      height: 3,
      '--dx': `${(Math.random() - 0.5) * 90}px`,
      animationDuration: `${11 + Math.random() * 12}s`,
      animationDelay: `-${Math.random() * 20}s`,
    })),
  )

  useEffect(() => {
    // if the phone blocks autoplay the first frame stays up, and the message still shows
    void video.current?.play().catch(() => {})
    const t = window.setTimeout(() => done.current(), SECONDS * 1000)
    return () => clearTimeout(t)
  }, [])

  return (
    <div className="rx-eyes">
      <div className="rx-eyes-dust" aria-hidden="true">
        {specks.current.map((style, i) => (
          <i key={i} style={style} />
        ))}
      </div>
      <div className="rx-eyes-stage">
        {!failed && (
          <video
            ref={video}
            src={`${eyesVideo}#t=0.01`}
            muted
            autoPlay
            loop
            playsInline
            preload="auto"
            aria-label="Her eyes"
            onError={() => setFailed(true)}
            style={{ display: 'block', width: '100%', maxWidth: 560, maxHeight: '44dvh', aspectRatio: '432 / 330', margin: '0 auto', objectFit: 'cover', objectPosition: '50% 46%', maskImage: FEATHER, WebkitMaskImage: FEATHER }}
          />
        )}
        <div className="rx-eyes-msg">
          <p style={{ animationDelay: '1s' }}>YOO HABIBAAA WASSUPP 😎.</p>
          <p style={{ animationDelay: '2s' }}>JUST WANTED TO TELL YOU SORRY BROO LOVE YOU FROM DEEP OF MY HEART BE A GOOD BABY AND FORGIVE NOWW😌😛.</p>
          <p style={{ animationDelay: '4s' }}>WARNA I WONT DANCE AAPKE SATH BAAD ME😛🤭💋💋💋.</p>
          <p style={{ animationDelay: '5.5s' }}>ALRIGHT BRO SEE YOU SOON💋💋.</p>
        </div>
      </div>
    </div>
  )
}
