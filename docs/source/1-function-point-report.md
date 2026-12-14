# Function Point Estimation Report

ProctorX, Case Study 10. Every input figure comes from the case study. Anything we chose ourselves is marked as an assumption.

## 1. Unadjusted function points (UFP)

| Function type | Complexity | Count (given) | Standard weight | Points |
| --- | --- | ---: | ---: | ---: |
| External inputs (EI) | Average | 22 | 4 | 88 |
| External outputs (EO) | Average | 17 | 5 | 85 |
| External inquiries (EQ) | Simple | 9 | 3 | 27 |
| Internal logical files (ILF) | Complex | 6 | 15 | 90 |
| External interface files (EIF) | Average | 4 | 7 | 28 |
| **UFP** | | | | **318** |

UFP = 88 + 85 + 27 + 90 + 28 = **318**

## 2. Value adjustment factor (VAF) and adjusted function points (AFP)

ΣF is the sum of the 14 general system characteristics, each rated 0 to 5. It can range from 0 to 70, so VAF can range from 0.65 to 1.35. The case study gives ΣF = 43.

```text
VAF = 0.65 + (0.01 × ΣF)
    = 0.65 + (0.01 × 43)
    = 0.65 + 0.43
    = 1.08

AFP = UFP × VAF = 318 × 1.08 = 343.44
```

A VAF above 1.00 means the system is harder than average to build. Here it adds 8%.

## 3. Converting AFP to KLOC

The chosen language is TypeScript. QSM's published table (v5.0) has no TypeScript row, so we use its closest relative, JavaScript: average 47, median 53, range 31 to 63 lines per function point. **Assumption:** 53, the median, which is also QSM's figure for Java, another typed language.

```text
LOC = 343.44 × 53 = 18,202 ≈ 18.20 KLOC
```

Source: [QSM Function Point Languages Table](https://www.qsm.com/resources/function-point-languages-table).

## 4. COCOMO estimate

Basic COCOMO: effort E = a × KLOC^b person-months, schedule D = 2.5 × E^c months.

| Mode | a, b, c | Effort | Schedule | Average staff |
| --- | --- | ---: | ---: | ---: |
| Organic | 2.4, 1.05, 0.38 | 50.51 PM | 11.10 months | 4.5 |
| **Semi-detached (chosen)** | 3.0, 1.12, 0.35 | **77.35 PM** | **11.45 months** | 6.8 |

**Why semi-detached:** the code base is small, which suits organic mode, but the system has strict timing, access-control and evidence requirements and follows a breach. Organic mode assumes a familiar problem with loose constraints, and that is not this project.

### How sensitive is the result to the conversion factor?

| LOC per FP | KLOC | Semi-detached effort | 12% security budget |
| ---: | ---: | ---: | ---: |
| 47 (average) | 16.14 | 67.61 PM | 8.11 PM |
| **53 (median, used)** | **18.20** | **77.35 PM** | **9.28 PM** |
| 63 (highest) | 21.64 | 93.87 PM | 11.26 PM |

The conversion factor alone moves the estimate by about 26 person-months. The AFP of 343.44 does not move at all.

### Comparison with a direct function point estimate

| Method | Effort | What it depends on |
| --- | ---: | --- |
| Direct from FP, at 10 FP per person-month (assumption) | 34.34 PM | One productivity figure |
| COCOMO organic | 50.51 PM | KLOC guess and mode |
| COCOMO semi-detached | 77.35 PM | KLOC guess and mode |

The methods differ by more than two to one. COCOMO takes a size in KLOC, which at this stage exists only because we converted it from function points, so the COCOMO figure carries the conversion error as well as its own. The direct FP method skips that step, but depends on a productivity figure that should come from the organisation's past projects. With no history available, we plan with the higher, semi-detached figure.

## 5. Why function points work before code exists, and LOC does not

1. **They can be counted now.** The 22 inputs, 17 outputs, 9 inquiries and 10 files come from the requirements. There are no lines to count yet, so an early LOC figure is a guess presented as a measurement.
2. **They do not depend on the language.** The same 318 points would be about 16, 18 or 22 KLOC depending only on the conversion factor.
3. **They follow scope.** Add an appeal form and the EI count rises by one, which is four more unadjusted points. Nobody can say honestly how many lines that is.
4. **LOC rewards the wrong thing.** One Prisma query can replace dozens of lines of SQL. Measured in lines, better engineering looks like less work.

LOC becomes useful **after** code exists, for checking the conversion factor and for defect density. Our working prototype has about 8,600 non-blank lines (application, styles and schema) and about 2,900 lines of tests. It does not implement every function in the case study's counts, such as the four external interfaces, so this is not evidence for or against the 18.20 KLOC estimate.

## 6. Is 12% of effort enough for security testing?

12% of 77.35 PM is **9.28 person-months**, or a little under one person for the whole 11.45-month schedule.

**Our position: no. 12% is a minimum, not a sufficient budget, for this project.**

- **A percentage of effort measures size, and the risk here is not about size.** The original breach was one design decision: send the paper early and cache it. A leaked paper costs the same whether the system has 5 or 50 KLOC.
- **The history raises the prior.** This exact class of failure has already happened to this client. Candidates know to look for it, and a second leak would be judged far more harshly than the first.
- **The budget has several jobs.** It must cover access control, pre-start exposure, API abuse, audit tampering and regression on every release. Manual penetration testing alone can use much of it.
- **What it does buy.** 9.28 PM is enough to automate every attack in the [security test plan](./4-security-test-plan.md) and run it on each change. That is a sound base.

**Recommendation:**

1. Keep the 12% for building and running the in-house security suite.
2. Fund the independent penetration test, and the accuracy trial, separately.
3. Make release depend on evidence, not on hours spent. If SEC-01 fails, the exam does not go live, however much budget has been used.

Passing every test inside the 12% shows that known attacks fail. It does not show that the system is secure. Remaining risks are in the [risk register](./6-risk-register-and-ethics.md).
