import { Prisma } from '@prisma/client'

const legacyPrefixSha256 = 'f2686a3613280143437e4a91989e1cce8e574d55a0720d24d92c72ec153ded3d'

// Use in GeneratedImage queries. The size guard avoids detoasting large inline images.
export const isHistoricalPlaceholder = Prisma.sql`
  CASE WHEN "originalKey" IS NULL AND "thumbnailKey" IS NULL
    AND "mimeType" IS NULL AND "byteLength" IS NULL AND "sha256" IS NULL
    AND octet_length("imageUrl") = 50
  THEN substring("imageUrl" FROM 38) COLLATE "C" ~ '^[1-9][0-9]{12}$'
    AND sha256(convert_to(substring("imageUrl" FROM 1 FOR 37), 'UTF8')) = decode(${legacyPrefixSha256}, 'hex')
  ELSE false END
`
