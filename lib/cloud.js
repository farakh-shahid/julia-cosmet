function usePostgres() {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());
}

function useBlob() {
  return Boolean(
    (process.env.BLOB_READ_WRITE_TOKEN && process.env.BLOB_READ_WRITE_TOKEN.trim()) ||
      (process.env.BLOB_STORE_ID && process.env.BLOB_STORE_ID.trim())
  );
}

function isHosted() {
  return usePostgres() && useBlob();
}

module.exports = { usePostgres, useBlob, isHosted };
