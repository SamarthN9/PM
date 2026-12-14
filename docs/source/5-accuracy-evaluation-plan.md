# Accuracy Evaluation Plan

How false positives and false negatives are measured before go-live. The limits come from the case study and are requirements AR-01 and AR-02 in the [SRS](./2-srs.md).

## 1. What is measured

| | Flagged | Not flagged |
| --- | --- | --- |
| **Cheating attempt** | True positive (TP) | False negative (FN) |
| **Honest attempt** | False positive (FP) | True negative (TN) |

```text
False positive rate = FP / (FP + TN)     must be below 2%
False negative rate = FN / (FN + TP)     must be below 5%
```

- The unit is one exam attempt, not one event.
- A false positive is counted when the **flag** is raised, even if a reviewer later clears it. Counting only confirmed flags would hide the burden on honest candidates. That burden is real: a flag for leaving the page also locks the exam until a person decides.
- The share of flags confirmed wrongly after human review is reported as well, as a separate figure.

## 2. Stage 1: rule check on synthetic data (done)

`tests/accuracy-eval.test.ts` sends 80 labelled scenarios through the real rules and database.

| Scenario | Label | Attempts | Flagged |
| --- | --- | ---: | ---: |
| No absences | Honest | 40 | 0 |
| One or two slips | Honest | 18 | 0 |
| Three genuine interruptions | Honest | 2 | 2 |
| Repeated switching | Cheating | 10 | 10 |
| Requesting a paper that is not open | Cheating | 8 | 8 |
| Second person in the room, no browser activity | Cheating | 2 | 0 |

| Result | Value | Limit | |
| --- | ---: | ---: | --- |
| False positive rate | 2 / 60 = 3.33% | < 2% | **Not met** |
| False negative rate | 2 / 20 = 10.00% | < 5% | **Not met** |
| False negative rate, cheating visible to the browser | 0 / 18 = 0% | | |

**What this does and does not show.** We chose how many scenarios of each kind to include, so these percentages describe our mix and not real candidates. The run proves that the rules behave as written. It cannot prove that either limit is met, and it would be wrong to adjust the mix until it passed.

It does reveal two facts that a larger sample will not change:

1. Three genuine interruptions look the same as three deliberate ones.
2. Cheating that never touches the browser cannot be seen. ProctorX has no camera, by design.

## 3. Stage 2: labelled trial (required before go-live)

### Sample size

A trial must be large enough for its result to mean something. Even zero flags among 60 honest attempts would not show a rate below 2%. Using an exact one-sided binomial test at 95% confidence:

| Claim | Attempts needed with 0 errors | Planned attempts | Passes with at most |
| --- | ---: | ---: | ---: |
| False positive rate below 2% | 149 | **1,000 honest** | **12 flagged** |
| False negative rate below 5% | 59 | **400 cheating** | **12 missed** |

### Where the labels come from

- **Honest attempts:** volunteers sit a practice exam at home with their usual computer and household. They are told there is nothing to gain by cheating, and each reports interruptions afterwards. At least a quarter share a home, and older candidates, phone and tablet users and people using assistive technology are included deliberately, because an average can hide unfairness to a group.
- **Cheating attempts:** volunteers are each given a script, such as searching the web, messaging a friend, using a second device, or being helped by someone in the room. The label is the script, so it is certain.
- Reviewers do not know which attempts are scripted.

### Procedure

1. Freeze the rules and record their version before collecting data.
2. Tune thresholds only on a separate pilot of about 100 attempts. Never tune on the trial data.
3. Run the trial, count TP, FP, TN and FN, and report both rates with 95% confidence limits.
4. Report each kind of cheating separately, and the false positive rate for each group of candidates.
5. Have someone outside the project team repeat the calculation from the raw data.

### Decision

![Figure 1. Deciding whether to go live](../flowcharts/10-accuracy-decision.png)

| Result | Action |
| --- | --- |
| Both limits met | Go live and continue to stage 3 |
| False positive limit missed | **Do not go live.** Raise the threshold or remove the rule, then run a new trial |
| Only the false negative limit missed | Do not claim AR-02. The certification body decides, in writing, whether to narrow the claim to cheating visible to the browser and cover the rest by other means, such as test centres for high-stakes papers |

The second and third rows differ because the policy (AR-03) protects honest candidates first.

## 4. Stage 3: after go-live

Real exams have no certain labels, so the rates can only be estimated. Each month, report:

- the share of attempts flagged
- the share of flags cleared by a reviewer, and the share of appeals accepted
- how many exams were locked, and how long candidates waited for a decision
- a second, independent review of a random sample of unflagged attempts

If the share of flagged attempts passes 2%, pause the rule and investigate. Most candidates are honest, so a rate above 2% is an early sign of false positives.

## 5. Limits of this plan

- Volunteers may behave better than real candidates, and scripted cheating is simpler than real cheating.
- A false negative rate for help from inside the room will be close to 100%. It is reported openly and not averaged away.
