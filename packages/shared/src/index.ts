export type DocumentStatus =
  | "pending"
  | "parsing"
  | "embedding"
  | "ready"
  | "failed";

export interface UserPublic {
  id: string;
  email: string;
}

export interface DocumentSummary {
  id: string;
  name: string;
  createdAt: string;
  currentVersion: DocumentVersionSummary | null;
  versions: DocumentVersionSummary[];
}

export interface DocumentVersionSummary {
  id: string;
  versionNo: number;
  filename: string;
  mime: string;
  bytes: number;
  status: DocumentStatus;
  statusError: string | null;
  usedOcr: boolean;
  chunkCount: number;
  createdAt: string;
}

export interface ChatSessionSummary {
  id: string;
  title: string;
  createdAt: string;
}

export interface ChatCitation {
  chunkId: string;
  documentId: string;
  documentName: string;
  versionNo: number;
  pageFrom: number;
  pageTo: number;
  snippet: string;
  source: "text" | "ocr";
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  citations: ChatCitation[];
}
