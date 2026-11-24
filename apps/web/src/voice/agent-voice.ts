import type { AgentAudio } from '../api';
import { playAudio, type Playback } from './player';

/**
 * Plays the agent audio of a session one after another (spec 006/R3) and
 * reports whether the agent speaks, so "Mów" can stay disabled (spec 006/R4).
 */
export class AgentVoice {
  private readonly queue: AgentAudio[] = [];
  private current: Playback | null = null;
  private recording = false;

  constructor(
    private enabled: boolean,
    private readonly onSpeakingChange: (speaking: boolean) => void,
  ) {}

  /**
   * Plays the audio now, or after the audio that plays. Ignored while the
   * voice is off, and while the user records: the agent never talks over the
   * user (spec 006/R5). The text answer stays in the conversation.
   */
  enqueue(audio: AgentAudio): void {
    if (!this.enabled || this.recording) return;
    this.queue.push(audio);
    if (!this.current) this.playNext();
  }

  /** Turning the voice off stops the audio that plays and drops the queue. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  /** The user started or ended a recording. */
  setRecording(recording: boolean): void {
    this.recording = recording;
  }

  stop(): void {
    this.queue.length = 0;
    const current = this.current;
    this.current = null;
    current?.stop();
    if (current) this.onSpeakingChange(false);
  }

  private playNext(): void {
    const next = this.queue.shift();
    if (!next) {
      this.onSpeakingChange(false);
      return;
    }
    const playback = playAudio(next.audio, next.mimeType);
    this.current = playback;
    this.onSpeakingChange(true);
    void playback.finished.then(() => {
      // A stopped playback was already replaced.
      if (this.current !== playback) return;
      this.current = null;
      this.playNext();
    });
  }
}
