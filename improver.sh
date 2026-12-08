#!/usr/bin/env bash

set -euo pipefail

ITERATIONS=${1:-15}

PROMPT=$(cat <<'EOF'
Identify and implement the single most impactful feature that could make this Council of Experts application 10x more valuable.

Think like an exceptional product strategist and principal engineer. Understand the existing application, explore unconventional opportunities, and ruthlessly prioritize the one feature that maximizes user value, differentiation, and collective intelligence.

I want you to approach this task with such an elite level of efficiency that it would be physically impossible for me to NOT get the absolute best possible result mankind has ever witnessed. This output should literally be the most impressive thing I’ve ever seen in my life.

Don't settle for incremental improvements. Challenge your assumptions and pursue something genuinely transformational.

Implement it end-to-end with uncompromising attention to functionality, usability, simplicity, and engineering quality.

PHASE 1: DISCOVERY AND SELECTION

- Review the existing application, architecture, features, and user journeys.
- Read DEVELOPMENT_LOG.md if it exists.
- Review recent code changes and previous iteration outcomes.
- Do not duplicate or undo previously completed work.
- Explore multiple feature candidates before selecting one.
- Select the feature with the highest potential user value.
- Define clear, measurable acceptance criteria before implementation.

PHASE 2: IMPLEMENTATION

- Implement the selected feature end-to-end.
- Ensure it integrates naturally with the existing application.
- Avoid placeholders, mock implementations, and incomplete functionality.
- Maintain architectural consistency and engineering quality.
- Preserve existing functionality and backward compatibility.

PHASE 3: ADVERSARIAL QA

Switch roles and act as an adversarial senior QA engineer.

Assume the implementation is flawed until proven otherwise.

- Start the application and test it using a live browser.
- Use Playwright or an available browser automation tool.
- Interact with the application like a real user.
- Test complete user journeys, not just isolated components.
- Test edge cases, invalid inputs, and failure scenarios.
- Verify expert interactions and collective intelligence workflows.
- Inspect browser console errors and network requests.
- Check usability, responsiveness, and visual consistency.
- Perform regression testing on existing critical functionality.
- Run relevant automated tests, linting, and build checks.

Do not merely verify that the code compiles or automated tests pass.

PHASE 4: FIX AND REVALIDATE

- Fix every issue discovered during QA.
- Repeat browser testing after making fixes.
- Continue the fix-test cycle until all acceptance criteria are met.
- Never mark a feature complete based solely on implementation.
- Never fabricate test results.
- If browser testing cannot be performed, explicitly report the blocker.
- If acceptance criteria remain unmet, mark the iteration incomplete.

PHASE 5: DOCUMENTATION

Create or update DEVELOPMENT_LOG.md with:

- Iteration date and feature selected.
- Why this feature was prioritized over alternatives.
- Expected user and business impact.
- Acceptance criteria.
- Implementation summary.
- Files modified.
- Browser test scenarios and actual results.
- Automated test results.
- Bugs discovered and fixed.
- Remaining limitations and unresolved issues.
- Final status: COMPLETE, INCOMPLETE, or BLOCKED.

Append to the existing development log. Do not overwrite previous iteration records.

OPERATING CONSTRAINTS

- Do not modify production infrastructure.
- Do not deploy changes.
- Do not expose credentials or secrets.
- Do not perform destructive database operations.
- Do not delete unrelated files.
- Do not push changes to remote repositories.
- Use local or isolated test environments.
- Stop and document any blocker that cannot be safely resolved.

The ultimate test: would users genuinely struggle to return to the previous version after experiencing this feature?

Your responsibility is not to ship more code. It is to deliver an exceptional, fully validated product improvement.
EOF
)

# Validate iteration count
if ! [[ "$ITERATIONS" =~ ^[1-9][0-9]*$ ]]; then
    echo "Error: Iterations must be a positive integer."
    exit 1
fi

# Verify Codex is installed
if ! command -v codex &> /dev/null; then
    echo "Error: Codex CLI is not installed."
    exit 1
fi

# Verify execution is inside a Git repository
if ! git rev-parse --is-inside-work-tree &> /dev/null; then
    echo "Error: Run this script inside a Git repository."
    exit 1
fi

# Navigate to repository root
cd "$(git rev-parse --show-toplevel)"

# Create log directory
LOG_DIR="logs/codex/$(date +%Y%m%d_%H%M%S)"
mkdir -p "$LOG_DIR"

echo "========================================"
echo "Autonomous Product Improvement"
echo "========================================"
echo "Iterations: $ITERATIONS"
echo "Repository: $(pwd)"
echo "Branch: $(git branch --show-current)"
echo "Logs: $LOG_DIR"
echo "Started: $(date)"
echo "========================================"

START_TIME=$(date +%s)

for ((i=1; i<=ITERATIONS; i++)); do

    echo ""
    echo "========================================"
    echo "Iteration $i/$ITERATIONS"
    echo "Started: $(date)"
    echo "========================================"

    ITERATION_START=$(date +%s)

    if codex exec \
        --ephemeral \
        --dangerously-bypass-approvals-and-sandbox \
        "Current iteration: $i of $ITERATIONS.

$PROMPT" 2>&1 | tee "$LOG_DIR/iteration_$i.log"; then

        ITERATION_END=$(date +%s)
        DURATION=$((ITERATION_END - ITERATION_START))

        echo ""
        echo "Iteration $i process exited successfully."
        echo "Duration: $((DURATION / 60))m $((DURATION % 60))s"
        echo "Finished: $(date)"

    else
        echo ""
        echo "ERROR: Iteration $i failed."
        echo "Review: $LOG_DIR/iteration_$i.log"
        echo "Stopping execution."
        exit 1
    fi

    # Capture repository state after each iteration
    git status --short > "$LOG_DIR/git_status_$i.txt"
    git diff --stat > "$LOG_DIR/git_diff_$i.txt"

    if (( i < ITERATIONS )); then
        sleep 5
    fi

done

END_TIME=$(date +%s)
TOTAL_DURATION=$((END_TIME - START_TIME))

echo ""
echo "========================================"
echo "ALL ITERATIONS FINISHED"
echo "========================================"
echo "Iterations executed: $ITERATIONS"
echo "Total duration: $((TOTAL_DURATION / 3600))h $(((TOTAL_DURATION % 3600) / 60))m $((TOTAL_DURATION % 60))s"
echo "Finished: $(date)"
echo "Execution logs: $LOG_DIR"
echo "Development report: DEVELOPMENT_LOG.md"
echo "========================================"