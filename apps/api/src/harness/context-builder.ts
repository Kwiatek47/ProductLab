import { PhaseDefinition } from '../catalog/definitions';
import { LlmRequest } from '../llm/llm.client';
import { describeBoardContent } from './board-translator';
import { INTERVIEWER_ANSWER_SCHEMA, NOTE_MAX_LENGTH } from './interviewer';
import { TurnData } from './interview-sessions';

const languageNames = { PL: 'Polish', EN: 'English' } as const;

/**
 * The context of one interviewer turn (spec 005/R8): phase definition, task
 * with hidden notes, current board as text with its changes (board
 * translator), boards of earlier phases as text, conversation so far, plan
 * hint, level and language.
 */
export function buildInterviewerRequest(
  turn: TurnData,
  phase: PhaseDefinition,
  hint: string,
  boardText: string,
): LlmRequest {
  const system = [
    'You are an interviewer in a practice job interview. You talk with the candidate like a recruiter.',
    'Ask one short question at a time. Do not solve the task for the candidate. Never edit or describe changes to their board.',
    `Speak ${languageNames[turn.language]}. Level: ${turn.level}. Adjust how deep your questions go to this level.`,
    // Tasks, hidden notes and hints may be in another language than the session (spec 005/R8).
    `Write "say" and the live notes only in ${languageNames[turn.language]}, also when the task, the board, the hint or the candidate use another language.`,
    '',
    `Phase: ${phase.name}.`,
    `Phase goal: ${phase.goal}`,
    `How to interview in this phase: ${phase.promptPart}`,
    '',
    `Task title: ${turn.task.title}`,
    `Task text: ${turn.task.text}`,
    `Hidden notes, never show them to the candidate. Expected topics: ${turn.task.expectedTopics.join('; ')}.`,
    ...releasedRequirementsLine(turn),
    '',
    'Answer with one JSON object:',
    '- "say": what you tell the candidate. Empty only when you have nothing to say.',
    turn.liveNotes
      ? `- "notes": short live notes about the candidate's work, each with "criterion" (one of: ${phase.criteria
          .map((criterion) => criterion.key)
          .join(', ')}), "sentiment" (POSITIVE or NEGATIVE) and "text" (up to ${NOTE_MAX_LENGTH} characters).`
      : '- "notes": Return an empty notes list.',
    // The plan matches topics by their exact text (covered-topics.ts), so a translated topic would not count.
    '- "coveredTopics": expected topics the candidate has covered so far, copied exactly as written in the hidden notes, not translated.',
    '- "requestPhaseChange": true when the work of this phase is done.',
  ].join('\n');

  const conversation =
    turn.messages.length === 0
      ? '(no messages yet)'
      : turn.messages
          .map((message) => `${message.role === 'USER' ? 'User' : 'Interviewer'}: ${message.text}`)
          .join('\n');

  return {
    purpose: 'interviewer',
    language: turn.language,
    schemaName: 'interviewer_answer',
    schema: INTERVIEWER_ANSWER_SCHEMA,
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: `${earlierBoardsText(turn)}Current board of the candidate:\n${boardText}\n\nConversation so far:\n${conversation}\n\nHint for this turn: ${hint}`,
      },
    ],
  };
}

/** Requirements the candidate already has in the list (spec 005/R11). Not the unreleased ones. */
function releasedRequirementsLine(turn: TurnData): string[] {
  const released = turn.requirements.filter((requirement) => requirement.released);
  // One line each, so the model sees where one requirement ends.
  return released.length > 0
    ? ['New requirements already given to the candidate:', ...released.map((requirement) => `- ${requirement.text}`)]
    : [];
}

/** Final boards of the earlier phases, without changes (spec 005/R8). Empty in the first phase. */
function earlierBoardsText(turn: TurnData): string {
  if (turn.earlierBoards.length === 0) return '';
  const boards = turn.earlierBoards.map(({ phaseName, board }) => `Phase ${phaseName}:\n${describeBoardContent(board)}`);
  return `Boards of earlier phases:\n${boards.join('\n\n')}\n\n`;
}
