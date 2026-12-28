let count = 0

/** Called for each request that may change something on the server, when sent and when answered. */
export const noteWrite = (method: string) => void (/^(GET|HEAD)$/i.test(method) || count++)

export const writeCount = () => count
