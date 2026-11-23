---
name: grill-me
description: Interview the user about a loose idea, in rounds, until every decision is settled. Stateless, writes no files. Run only when the user types /grill-me.
disable-model-invocation: true
argument-hint: "[idea to grill]"
---

# grill-me

Interview the user about the idea in `$ARGUMENTS` (or the idea they just described) until they can commit to it. The human-facing description of this skill is in [about.md](about.md).

## Rules

1. **Ask in rounds.** One round is the whole frontier: every open question whose prerequisites are already settled. Never ask a question that depends on an answer you have not heard yet.
2. **Build on answers.** After each round, restate the answers as decisions in one short list. Compute the next frontier from them.
3. **Format.** Number the questions. For each one, say in one line why it matters and give your recommended answer with its reason.
4. **Stay stateless.** Write no files and create no workspace. The result is the conversation.
5. **The user owns the scope.** Accept pushback and scope changes. "I don't know" is a valid answer. Do not press for a guess.
6. **Park ungrillable questions.** Some questions need something to react to, for example layout or how an interaction feels. Do not rephrase them. Name the question as ungrillable, suggest a throwaway prototype, and move on.
7. **Watch for passivity.** If the user accepts a whole round without changing anything, say so once and ask which answer they are least sure about.
8. **Watch the size.** If the number of open questions grows from round to round, stop and propose splitting the idea into smaller pieces.
9. **Finish when the frontier is empty.** Every branch is visited and no assumption is left unstated. Then list the decisions and the parked questions in the chat.
10. If a project or user instruction says to ask one question at a time, do that.
