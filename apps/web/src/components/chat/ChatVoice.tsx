import { useEffect, useRef, useState } from "react"
import { LoaderCircle, Mic, PhoneOff, Volume2 } from "lucide-react"
import {
  Room,
  RoomEvent,
  Track,
  createLocalAudioTrack,
  type LocalAudioTrack,
  type RemoteTrack,
} from "livekit-client"
import { Button } from "@/components/ui/button"
import { ApiError, startVoiceSession } from "@/lib/chat-api"
import { useAuthStore } from "@/store/auth.store"

type Props = {
  chatId: string
  token: string
  onTurnSaved: () => void
  disabled?: boolean
  onActiveChange?: (active: boolean) => void
}

type Speaker = "user" | "assistant"
type Caption = {
  segment: string
  timestamp: number
  text: string
  final: boolean
}
type Connection = { room: Room; close: () => void }

export default function ChatVoice(props: Props) {
  return <VoiceSession key={props.chatId} {...props} />
}

function VoiceSession({ chatId, token, disabled, onTurnSaved, onActiveChange }: Props) {
  const connection = useRef<Connection | null>(null)
  const audioOutput = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ onTurnSaved, onActiveChange })
  const [status, setStatus] = useState<"idle" | "connecting" | "live" | "reconnecting">("idle")
  const [assistantConnected, setAssistantConnected] = useState(false)
  const [audioBlocked, setAudioBlocked] = useState(false)
  const [error, setError] = useState("")
  const [captions, setCaptions] = useState<Partial<Record<Speaker, Caption>>>({})

  useEffect(() => {
    callbacks.current = { onTurnSaved, onActiveChange }
  }, [onTurnSaved, onActiveChange])

  useEffect(() => () => {
    const current = connection.current
    connection.current = null
    current?.close()
    if (current) callbacks.current.onActiveChange?.(false)
  }, [])

  function stopVoice(message = "") {
    const current = connection.current
    connection.current = null
    current?.close()
    callbacks.current.onActiveChange?.(false)
    setStatus("idle")
    setAssistantConnected(false)
    setAudioBlocked(false)
    setCaptions({})
    setError(message)
  }

  async function connectVoice() {
    if (connection.current || disabled) return
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Microphone access requires HTTPS or localhost.")
      return
    }

    const room = new Room()
    const abort = new AbortController()
    const audioTracks = new Map<RemoteTrack, HTMLMediaElement>()
    const savedTurns = new Set<string>()
    let microphone: LocalAudioTrack | undefined
    const isCurrent = () => connection.current?.room === room

    function attachAudio(track: RemoteTrack) {
      if (track.kind !== Track.Kind.Audio || !isCurrent() || audioTracks.has(track)) return
      const element = track.attach()
      element.autoplay = true
      audioOutput.current?.append(element)
      audioTracks.set(track, element)
    }

    function detachAudio(track: RemoteTrack) {
      const element = audioTracks.get(track)
      if (!element) return
      track.detach(element)
      element.remove()
      audioTracks.delete(track)
    }

    function updatePlayback() {
      if (isCurrent()) setAudioBlocked(!room.canPlaybackAudio)
    }

    function updateParticipants() {
      if (isCurrent()) setAssistantConnected(room.remoteParticipants.size > 0)
    }

    function onReconnecting() {
      if (isCurrent()) setStatus("reconnecting")
    }

    function onReconnected() {
      if (!isCurrent()) return
      setStatus("live")
      callbacks.current.onTurnSaved()
    }

    function onDisconnected() {
      if (isCurrent()) stopVoice("The voice connection ended.")
    }

    function close() {
      abort.abort()
      microphone?.stop()
      room
        .off(RoomEvent.TrackSubscribed, attachAudio)
        .off(RoomEvent.TrackUnsubscribed, detachAudio)
        .off(RoomEvent.AudioPlaybackStatusChanged, updatePlayback)
        .off(RoomEvent.ParticipantConnected, updateParticipants)
        .off(RoomEvent.ParticipantDisconnected, updateParticipants)
        .off(RoomEvent.Reconnecting, onReconnecting)
        .off(RoomEvent.Reconnected, onReconnected)
        .off(RoomEvent.Disconnected, onDisconnected)
      room.unregisterTextStreamHandler("lk.transcription")
      room.unregisterTextStreamHandler("chat.turn.saved")
      for (const track of audioTracks.keys()) detachAudio(track)
      void room.disconnect().catch(() => undefined)
    }

    connection.current = { room, close }
    setError("")
    setStatus("connecting")
    callbacks.current.onActiveChange?.(true)

    room
      .on(RoomEvent.TrackSubscribed, attachAudio)
      .on(RoomEvent.TrackUnsubscribed, detachAudio)
      .on(RoomEvent.AudioPlaybackStatusChanged, updatePlayback)
      .on(RoomEvent.ParticipantConnected, updateParticipants)
      .on(RoomEvent.ParticipantDisconnected, updateParticipants)
      .on(RoomEvent.Reconnecting, onReconnecting)
      .on(RoomEvent.Reconnected, onReconnected)
      .on(RoomEvent.Disconnected, onDisconnected)

    room.registerTextStreamHandler("lk.transcription", async (reader, participant) => {
      const { id, attributes, timestamp } = reader.info
      const segment = attributes?.["lk.segment_id"] ?? id
      const trackId = attributes?.["lk.transcribed_track_id"]
      const role: Speaker = participant.identity === room.localParticipant.identity
        || (trackId !== undefined && room.localParticipant.trackPublications.has(trackId))
        ? "user"
        : "assistant"
      const final = attributes?.["lk.transcription_final"] === "true"
      let text = ""

      try {
        for await (const chunk of reader.withAbortSignal(abort.signal)) {
          if (!isCurrent()) return
          text += chunk
          if (!text.trim()) continue
          const caption = { segment, timestamp, text, final }
          setCaptions((previous) => {
            const current = previous[role]
            if (current && (current.timestamp > timestamp || (current.segment === segment && current.final && !final))) {
              return previous
            }
            if (role === "user" && current?.segment !== segment) return { user: caption }
            if (role === "assistant" && previous.user && timestamp < previous.user.timestamp) return previous
            return { ...previous, [role]: caption }
          })
        }
      } catch {
        // LiveKit can close an unfinished caption when a room or a turn ends.
      }
    })

    room.registerTextStreamHandler("chat.turn.saved", async (reader, participant) => {
      if (participant.identity === room.localParticipant.identity) return
      try {
        const event: unknown = JSON.parse(await reader.readAll({ signal: abort.signal }))
        if (
          !isCurrent() || typeof event !== "object" || event === null
          || !("chatId" in event) || event.chatId !== chatId
          || !("turnId" in event) || typeof event.turnId !== "string" || savedTurns.has(event.turnId)
        ) return
        savedTurns.add(event.turnId)
        // The saved HTTP transcript is authoritative. The active captions stay in sync with audio.
        callbacks.current.onTurnSaved()
      } catch {
        // An incomplete stream can be recovered by refreshing after reconnection.
      }
    })

    // Start audio while the button click still counts as a user gesture.
    void room.startAudio().catch(updatePlayback)
    try {
      const track = await createLocalAudioTrack()
      if (!isCurrent()) {
        track.stop()
        return
      }
      microphone = track
      const session = await startVoiceSession(token, chatId, abort.signal)
      if (!isCurrent()) return
      await room.connect(session.serverUrl, session.token)
      if (!isCurrent()) {
        void room.disconnect().catch(() => undefined)
        return
      }
      await room.localParticipant.publishTrack(track, { source: Track.Source.Microphone })
      if (!isCurrent()) return
      updateParticipants()
      updatePlayback()
      setStatus("live")
    } catch (cause) {
      if (!isCurrent()) return
      if (cause instanceof ApiError && cause.status === 401) {
        stopVoice()
        useAuthStore.getState().logout()
        return
      }
      const message = cause instanceof DOMException && cause.name === "NotAllowedError"
        ? "Allow microphone access to start voice mode."
        : cause instanceof Error ? cause.message : "Voice could not connect."
      stopVoice(message)
    }
  }

  function enableAudio() {
    const room = connection.current?.room
    if (room) {
      const updatePlayback = () => {
        if (connection.current?.room === room) setAudioBlocked(!room.canPlaybackAudio)
      }
      void room.startAudio().then(updatePlayback, updatePlayback)
    }
  }

  const active = status !== "idle"
  const busy = status === "connecting" || status === "reconnecting"

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {active ? (
          <>
            <span role="status" className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              {busy ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : (
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
              )}
              {status === "connecting" ? "Connecting voice…" : status === "reconnecting" ? "Reconnecting…" : (
                assistantConnected ? "Voice connected" : "Waiting for assistant…"
              )}
            </span>
            {audioBlocked && (
              <Button type="button" size="sm" variant="outline" onClick={enableAudio}>
                <Volume2 aria-hidden /> Enable audio
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={() => stopVoice()}>
              <PhoneOff aria-hidden /> {status === "connecting" ? "Cancel" : "End voice"}
            </Button>
          </>
        ) : (
          <Button type="button" variant="ghost" onClick={() => void connectVoice()} disabled={disabled}>
            <Mic aria-hidden /> Voice
          </Button>
        )}
      </div>
      {active && (captions.user || captions.assistant) && (
        <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border bg-muted/40 px-3 py-2.5">
          <p className="text-xs font-medium text-muted-foreground">Live captions</p>
          {(["user", "assistant"] as const).map((role) => captions[role] && (
            <p key={role} className="wrap-break-word text-sm">
              <span className="mr-2 font-medium">{role === "user" ? "You" : "Assistant"}</span>
              {captions[role].text}
            </p>
          ))}
        </div>
      )}
      {error && <p role="alert" className="max-w-lg text-xs text-destructive">{error}</p>}
      <div ref={audioOutput} hidden aria-hidden />
    </div>
  )
}
