/**
 * Schema and Integrity Validator for Semantic Verifier Output
 * Checkpoint 3C.4 (ESM)
 */

function parseStrictBoolean(value) {
  if (typeof value === 'boolean') return { valid: true, value };
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return { valid: true, value: true };
    if (normalized === 'false') return { valid: true, value: false };
  }
  return { valid: false, value: undefined };
}

export function validateSemanticVerificationOutput(output) {
  const errors = [];

  if (!output || typeof output !== 'object' || Array.isArray(output)) {
    return {
      isValid: false,
      errors: ['Verifier output must be a valid JSON object.'],
    };
  }

  const requiredBooleanFields = [
    'valid',
    'questionSolvable',
    'answerCorrect',
    'explanationConsistent',
    'conceptMatch',
    'questionTypeValid',
    'ambiguityDetected',
  ];

  const parsedBooleans = {};
  for (const field of requiredBooleanFields) {
    if (output[field] === undefined || output[field] === null) {
      errors.push(`Missing required boolean field "${field}".`);
      continue;
    }
    const parsed = parseStrictBoolean(output[field]);
    if (!parsed.valid) {
      errors.push(`Field "${field}" must be a boolean.`);
    } else {
      parsedBooleans[field] = parsed.value;
    }
  }

  // difficultyMatch is advisory per verification prompt: reject malformed values, do not fabricate if omitted
  let parsedDifficultyMatch = undefined;
  if (output.difficultyMatch !== undefined && output.difficultyMatch !== null) {
    const parsed = parseStrictBoolean(output.difficultyMatch);
    if (!parsed.valid) {
      errors.push('Field "difficultyMatch" must be a boolean when provided.');
    } else {
      parsedDifficultyMatch = parsed.value;
    }
  }

  // issues array validation
  let issues = [];
  if (output.issues !== undefined && output.issues !== null) {
    if (!Array.isArray(output.issues)) {
      errors.push('Field "issues" must be an array of strings.');
    } else {
      issues = output.issues.map((item) => String(item));
    }
  }

  // independentAnswer is strictly required — never fabricate fallback answers like 'A'
  const rawIndAnswer = output.independentAnswer;
  const hasIndAnswer =
    rawIndAnswer !== undefined &&
    rawIndAnswer !== null &&
    (typeof rawIndAnswer === 'string'
      ? rawIndAnswer.trim().length > 0
      : Array.isArray(rawIndAnswer)
        ? rawIndAnswer.length > 0
        : typeof rawIndAnswer === 'number'
          ? Number.isFinite(rawIndAnswer)
          : true);

  if (!hasIndAnswer) {
    errors.push('Missing or empty required field "independentAnswer".');
  }

  // confidence is strictly required and must be a finite number in [0, 1] — never fabricate 0.95
  let confidence = undefined;
  if (output.confidence === undefined || output.confidence === null) {
    errors.push('Missing required numeric field "confidence".');
  } else if (typeof output.confidence === 'number') {
    if (!Number.isFinite(output.confidence) || output.confidence < 0 || output.confidence > 1) {
      errors.push('Field "confidence" must be a finite number between 0 and 1.');
    } else {
      confidence = output.confidence;
    }
  } else if (typeof output.confidence === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(output.confidence)) {
    const parsed = parseFloat(output.confidence);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
      errors.push('Field "confidence" must be a finite number between 0 and 1.');
    } else {
      confidence = parsed;
    }
  } else {
    errors.push('Field "confidence" must be a finite number between 0 and 1.');
  }

  if (errors.length > 0) {
    return {
      isValid: false,
      errors,
    };
  }

  const correctedExplanation =
    typeof output.correctedExplanation === 'string' && output.correctedExplanation.trim().length > 0
      ? output.correctedExplanation.trim()
      : null;

  // Integrity Check: "valid" can only be true if all required criteria pass
  // Explanation is valid if explanationConsistent is true OR a valid correctedExplanation is supplied.
  const hasValidExplanation =
    parsedBooleans.explanationConsistent === true ||
    (correctedExplanation !== null && correctedExplanation.length >= 15);

  const passesAllCriteria =
    parsedBooleans.questionSolvable === true &&
    parsedBooleans.answerCorrect === true &&
    hasValidExplanation &&
    parsedBooleans.conceptMatch === true &&
    parsedBooleans.questionTypeValid === true &&
    parsedBooleans.ambiguityDetected === false;

  let effectiveValid = parsedBooleans.valid;
  if (parsedBooleans.valid && !passesAllCriteria) {
    effectiveValid = false;
    issues.push('Sanity check: "valid" was set to true despite failing one or more verification criteria.');
  }

  const sanitized = {
    valid: effectiveValid,
    questionSolvable: parsedBooleans.questionSolvable,
    answerCorrect: parsedBooleans.answerCorrect,
    explanationConsistent: parsedBooleans.explanationConsistent,
    conceptMatch: parsedBooleans.conceptMatch,
    questionTypeValid: parsedBooleans.questionTypeValid,
    ambiguityDetected: parsedBooleans.ambiguityDetected,
    difficultyMatch: parsedDifficultyMatch,
    issues,
    independentAnswer: rawIndAnswer,
    confidence: Number(confidence.toFixed(4)),
    correctedExplanation,
    verifiedDifficulty:
      typeof output.verifiedDifficulty === 'string' && output.verifiedDifficulty.trim().length > 0
        ? output.verifiedDifficulty.trim()
        : undefined,
  };

  return {
    isValid: true,
    errors: [],
    sanitized,
  };
}
