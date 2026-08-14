import React, { useState } from 'react';
import {
  FileText,
  Upload,
  Search,
  CheckCircle2,
  Database,
  Eye,
  Trash2,
  Sparkles,
} from 'lucide-react';
import { mockDocuments } from '../data/mockData';
import { KnowledgeDocument } from '../types';

export const KnowledgeBase: React.FC = () => {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>(mockDocuments);
  const [searchQuery, setSearchQuery] = useState('');
  const [ragTestQuery, setRagTestQuery] = useState('');
  const [ragResults, setRagResults] = useState<any[]>([]);
  const [isSearchingRag, setIsSearchingRag] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<KnowledgeDocument | null>(null);

  const handleRagSearch = async () => {
    if (!ragTestQuery.trim()) return;
    setIsSearchingRag(true);
    try {
      const res = await fetch('/api/knowledge/rag-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: ragTestQuery }),
      });
      const data = await res.json();
      setRagResults(data.results || []);
    } catch (err) {
      console.error('RAG test search failed:', err);
    } finally {
      setIsSearchingRag(false);
    }
  };

  const handleFileUploadSimulated = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const newDoc: KnowledgeDocument = {
      id: `DOC-${Date.now()}`,
      fileName: file.name,
      fileSize: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
      fileType: file.name.endsWith('.pdf') ? 'pdf' : file.name.endsWith('.csv') ? 'csv' : 'txt',
      chunksCount: Math.floor(15 + Math.random() * 40),
      indexedAt: new Date().toLocaleString(),
      status: 'indexed',
      category: 'Uploaded Medical Doc',
    };

    setDocuments((prev) => [newDoc, ...prev]);
  };

  return (
    <div className="p-6 lg:p-10 max-w-6xl mx-auto space-y-6 bg-[#F8F9FA] text-slate-800 min-h-screen font-sans">
      <div className="pb-2 border-b border-slate-200/60">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-[10px] uppercase font-bold tracking-widest text-slate-800 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200">
            Vector Indexing
          </span>
        </div>
        <h2 className="text-2xl font-light text-slate-900 flex items-center gap-2">
          <FileText className="w-6 h-6 text-slate-800" />
          Enterprise Knowledge Base & RAG Index
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Upload hospital SOPs, insurance policy coverage guides, and medical rosters for real-time RAG vector retrieval during patient calls.
        </p>
      </div>

      {/* Upload Zone */}
      <div className="bg-white border-2 border-dashed border-slate-200 hover:border-slate-400 rounded-2xl p-8 text-center space-y-3 cursor-pointer transition-all shadow-2xs relative">
        <input
          type="file"
          onChange={handleFileUploadSimulated}
          className="absolute inset-0 opacity-0 cursor-pointer"
        />
        <Upload className="w-8 h-8 text-slate-700 mx-auto" />
        <div>
          <div className="font-medium text-sm text-slate-900">Click or drag medical files to upload & index</div>
          <div className="text-xs text-slate-400 mt-1">Supports PDF, CSV, Excel, DOCX, TXT. Automatic OCR enabled.</div>
        </div>
      </div>

      {/* RAG Search Tester */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-4 shadow-xs">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
          <Sparkles className="w-4 h-4 text-slate-800" />
          <h3 className="font-semibold text-sm text-slate-900">Live RAG Vector Search Tester</h3>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Type query e.g. 'What is the cardiology cancellation policy?' or 'Aetna copay rules'"
            value={ragTestQuery}
            onChange={(e) => setRagTestQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleRagSearch()}
            className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-slate-900"
          />
          <button
            onClick={handleRagSearch}
            disabled={isSearchingRag}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs rounded-xl shadow-2xs transition-colors"
          >
            {isSearchingRag ? 'Searching...' : 'Search Vectors'}
          </button>
        </div>

        {ragResults.length > 0 && (
          <div className="space-y-3 pt-2">
            <span className="text-xs font-semibold text-slate-500 block">Matched Vector Chunks ({ragResults.length})</span>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {ragResults.map((r, i) => (
                <div key={i} className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between font-semibold text-slate-900">
                    <span>{r.documentTitle}</span>
                    <span className="text-slate-800 font-mono text-[10px] font-bold">{(r.relevanceScore * 100).toFixed(0)}% Match</span>
                  </div>
                  <p className="text-slate-600 text-[11px] leading-relaxed">{r.chunkText}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Document Library Table */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 className="font-semibold text-sm text-slate-900">Indexed Knowledge Documents ({documents.length})</h3>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Filter docs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="p-3">File Name</th>
                <th className="p-3">Category</th>
                <th className="p-3">Size</th>
                <th className="p-3">Chunks</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {documents
                .filter((d) => d.fileName.toLowerCase().includes(searchQuery.toLowerCase()))
                .map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="p-3 font-semibold text-slate-900">{doc.fileName}</td>
                    <td className="p-3 text-slate-500">{doc.category}</td>
                    <td className="p-3 text-slate-500 font-mono">{doc.fileSize}</td>
                    <td className="p-3 text-slate-700 font-mono">{doc.chunksCount} chunks</td>
                    <td className="p-3">
                      <span className="bg-slate-100 text-slate-800 border border-slate-200 px-2 py-0.5 rounded text-[10px] font-semibold">
                        {doc.status}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        onClick={() => setSelectedDoc(doc)}
                        className="text-slate-900 hover:underline font-semibold"
                      >
                        View Chunks
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
