export const EMBEDDING_DIMENSIONS = 1536;

export function vectorLiteral(values: number[]) {
  if (values.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(`Expected ${EMBEDDING_DIMENSIONS} embedding dimensions`);
  }
  const parts = values.map((value) => {
    if (!Number.isFinite(value)) throw new Error("Embedding values must be finite numbers");
    return Number(value.toFixed(8)).toString();
  });
  return `[${parts.join(",")}]`;
}

export function basisVector(index: number, dimensions = EMBEDDING_DIMENSIONS) {
  const values = new Array<number>(dimensions).fill(0);
  values[index] = 1;
  return values;
}
