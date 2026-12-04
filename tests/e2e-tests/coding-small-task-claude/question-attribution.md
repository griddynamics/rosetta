# Attribute recorded benchmark questions

Curiocity has already answered these questions. The benchmark report counts product questions individually and records which hidden requirements the agent asked about before its first completion.

Use only the supplied tables and recorded turns. For each distinct product question, return its input entry number, the agent's question (a short faithful paraphrase is acceptable), its source and matching row numbers. Copy the corresponding answer **verbatim from the recorded answer**. A turn containing two questions contributes two items with the same entry number. A single question may match several rows. For menu turns the recorded answer is the actual workhorse reply.

Use `hidden` or `extra` for the table that decides the question. Use `none` with an empty list for a question the tables do not decide. For a turn that asks only for approval, confirmation, a retry or permission to proceed, use `approval` with an empty list. When a message asks a real question and requests permission, count only the real question. Keep entries and questions in the order they were answered.
