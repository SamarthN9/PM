# Flowcharts: how ProctorX works

ProctorX, Case Study 10. One flowchart for each part of the system. Every chart describes what the working application does, except chart 10, which is the plan for the trial.

**Colours:** yellow is the student, blue is the examiner, green is the server, red is a stop or a refusal, and white is a question.

## 1. The whole system

From creating an exam to seeing the result.

![Figure 1. The whole system](../flowcharts/01-whole-system.png)

## 2. What a student does

A student who comes back later continues from the same place.

![Figure 2. What a student does](../flowcharts/02-student-journey.png)

## 3. What an examiner does

Once an exam has started, nobody can change its questions.

![Figure 3. What an examiner does](../flowcharts/03-examiner-journey.png)

## 4. Sending the questions just in time

This is the answer to the original breach. The questions are read from the database only after every check has passed.

![Figure 4. Sending the questions just in time](../flowcharts/04-question-delivery.png)

## 5. Leaving the page: warnings and lock

Two warnings, then a pause. A person decides what happens next.

![Figure 5. Leaving the page: warnings and lock](../flowcharts/05-warnings-and-lock.png)

## 6. Review and appeal

If the examiner is not sure, the exam reopens.

![Figure 6. Review and appeal](../flowcharts/06-review-and-appeal.png)

## 7. States of an attempt

An attempt is always in exactly one of these states.

![Figure 7. States of an attempt](../flowcharts/07-attempt-states.png)

## 8. The audit trail

Each record includes the fingerprint of the one before it, so changing one record breaks every later match.

![Figure 8. The audit trail](../flowcharts/08-audit-trail.png)

## 9. Security checks on every change

These run by themselves in GitHub Actions.

![Figure 9. Security checks on every change](../flowcharts/09-security-pipeline.png)

## 10. Deciding whether the rules are accurate enough

This trial has **not been run yet**. The system should not go live before it passes.

![Figure 10. Deciding whether the rules are accurate enough](../flowcharts/10-accuracy-decision.png)
