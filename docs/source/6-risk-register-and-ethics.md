# Risk Register and Ethics Note

## 1. Risk register

Likelihood (L) and impact (I) are scored 1 to 5 and multiplied. 15 or more is high, 8 to 14 is medium. The residual score is our estimate after the measures listed.

| ID | Type | Risk | L | I | Score | Measures | Residual | Owner |
| --- | --- | --- | ---: | ---: | ---: | --- | ---: | --- |
| **R-01** | Reputational | **False accusation:** an honest candidate is flagged, feels accused, and goes to the press or to court. One believable story can damage trust in every certificate issued. | 4 | 5 | **20** | Two warnings first; no flag below three absences; neutral wording; no automatic loss of marks; lost time returned; human review; written appeal answers; trial must show a rate below 2% | 8 | Head of certification |
| **R-02** | Security | **The paper leaks before the start again.** | 3 | 5 | **15** | Server-time check before questions are read; `no-store`; original attack repeated on every change; penetration test | 5 | Technical lead |
| **R-03** | Accuracy | **Cheating in the room is missed,** because the browser cannot see it. | 5 | 3 | **15** | Stated openly; question wording that resists look-up; test centres for high-stakes papers | 12 | Head of certification |
| **R-04** | Reputational | **The body claims more accuracy than it has shown.** | 3 | 5 | **15** | Go-live refused until the trial passes; limits published; results checked by an outsider | 5 | Project manager |
| **R-05** | Fairness | **One group is flagged more often,** for example people in shared homes or older candidates. | 3 | 4 | **12** | Rates reported per group; no camera or face analysis; large, plain interface; refresh and double events not counted | 6 | Review lead |
| **R-06** | Security | **Audit records are altered** to hide or invent evidence. | 2 | 5 | **10** | Hash-linked records; verification; newest fingerprint kept outside the system | 4 | Technical lead |
| **R-07** | Operational | **The service fails during an exam,** and thousands are affected at once. | 2 | 5 | **10** | Answers saved one by one; health check; documented rollback; load test before go-live (not yet done) | 6 | Operations lead |
| **R-08** | Operational | **Reviewers are overwhelmed.** 2% of 210,000 is 4,200 reviews a year, and tired reviewers approve without looking. | 3 | 4 | **12** | Budget for reviewers; no preselected decision; reason required; second review of a sample | 6 | Review lead |
| **R-09** | Security | **Passwords are guessed,** because there is no login rate limit yet. | 3 | 4 | **12** | Failed sign-ins are audited; add rate limiting before go-live | 4 | Technical lead |
| **R-10** | Technical | **Races and retries** create double submissions or inflated event counts. | 3 | 3 | **9** | Atomic updates; unique keys; event IDs; concurrency tests | 3 | Technical lead |
| **R-11** | Legal | **Personal data is mishandled.** Absence records can reveal facts about home life. | 2 | 4 | **8** | No camera, microphone or biometrics; only event type and time stored; set a retention period before go-live | 4 | Data protection officer |
| **R-12** | Operational | **A locked candidate is left waiting** because nobody is on duty. At a 2% flag rate this could be up to 4,200 locks a year, and many would fall in the same hour. | 4 | 4 | **16** | Clock stopped and time returned; locked candidates shown first on the Overview; reviewers on duty for every sitting; waiting time measured | 8 | Operations lead |

**The highest risk is reputational, not technical.** R-01 scores above the breach that started this project for two reasons. Every exam is a chance to flag an honest person, so it is more likely. And a leaked paper can be replaced, but a ruined reputation cannot.

## 2. Ethics note

> We chose to let some cheating through rather than accuse honest people, and we accept what that costs. Suppose a candidate's younger sibling runs into the room and the candidate looks away from the exam three times. A stricter system would call that cheating. We cannot see the sibling, so we do not know, and a system that does not know should not accuse. Both errors are real harms: each cheat we miss is unfair to everyone who studied, and may put an unqualified person into a job. But that harm is shared and can be corrected, because a certificate can be withdrawn when better evidence appears. A false accusation falls on one person who did nothing wrong, and an apology does not undo it. So we set the stricter limit on false positives, 2% against 5%, and we made the flag a question rather than a verdict: the candidate is warned twice, a person reviews it, the candidate answers it, and the reasons are recorded where neither side can quietly change them. We also refused to use cameras. They would catch more cheating, but they would put every honest candidate's home under watch, and the poorest and most crowded homes would be flagged most often. If someone says this makes us soft on cheating, our answer is that we would rather defend a certificate that a few people gained unfairly than a process that punished someone innocent.

### Questions to expect in the viva

**You lock people out. Is that not an automatic punishment?**
It is an automatic pause, and we do not pretend that it costs nothing. The candidate is warned twice first. The answers are kept, the clock stops, and the time comes back. Nothing is marked as failed. Only a person can end the exam, and if that person is not sure, the exam reopens. The real cost is stress and waiting, so someone must be on duty (R-12).

**Is this not unfair to honest candidates who lose a place to a cheat?**
Yes, and that is why there is a 5% limit on misses rather than none. We weigh the harms; we do not pretend that one is zero.

**Human review is there, so why not flag aggressively and let people sort it out?**
Because being reviewed is already a harm, and because volume damages judgement. At a 10% flag rate, reviewers would face 21,000 cases a year and would start to trust the machine.

**When would you change your mind?**
If a mistake could kill someone, as in a pilot's or surgeon's licence, a missed cheat could cost more than a wrongful review. We would then still not accuse automatically, but we would move the exam to a supervised test centre.

**Does your system meet the 2% and 5% limits?**
Not shown yet. Our synthetic run missed both, and it is too small to prove either. The [evaluation plan](./5-accuracy-evaluation-plan.md) says what would prove it, and the system should not go live before then.
