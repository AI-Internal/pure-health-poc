import React, { useState } from 'react';
import {
  Network,
  Search,
  Filter,
  Info,
  Layers,
  Sparkles,
} from 'lucide-react';
import { mockGraphNodes, mockGraphEdges } from '../data/mockData';
import { GraphNode } from '../types';

export const KnowledgeGraphExplorer: React.FC = () => {
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(mockGraphNodes[0]);
  const [filterType, setFilterType] = useState<string>('All');

  const nodeColors: Record<string, string> = {
    Patient: 'fill-slate-700 stroke-slate-300',
    Doctor: 'fill-slate-900 stroke-slate-300',
    Insurance: 'fill-slate-800 stroke-slate-300',
    SOP: 'fill-slate-600 stroke-slate-300',
    Department: 'fill-slate-700 stroke-slate-300',
    Condition: 'fill-slate-800 stroke-slate-300',
  };

  const filteredNodes = filterType === 'All'
    ? mockGraphNodes
    : mockGraphNodes.filter((n) => n.type === filterType);

  // Layout positions for graph nodes in SVG canvas
  const nodePositions: Record<string, { x: number; y: number }> = {
    'PAT-88231': { x: 220, y: 180 },
    'DOC-101': { x: 450, y: 120 },
    'DOC-102': { x: 450, y: 280 },
    'POL-AETNA': { x: 180, y: 340 },
    'SOP-24H': { x: 620, y: 180 },
    'DEP-CARDIO': { x: 620, y: 80 },
    'COND-ECG': { x: 380, y: 380 },
  };

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto space-y-6 text-slate-800 min-h-screen font-sans">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-[10px] uppercase font-bold tracking-widest text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
            Neo4j Graph Database
          </span>
        </div>
        <h2 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <Network className="w-6 h-6 text-slate-800" />
          Healthcare Knowledge Graph Explorer
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Explore relational graph connections between Patients, Doctors, Insurance Coverage, Procedures, and Hospital SOPs.
        </p>
      </div>

      {/* Filter Header */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-slate-200/80 text-xs shadow-2xs">
        <div className="flex items-center gap-2 flex-wrap">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="font-bold text-slate-700">Filter Node Types:</span>
          {['All', 'Patient', 'Doctor', 'Insurance', 'SOP', 'Department'].map((t) => (
            <button
              key={t}
              onClick={() => setFilterType(t)}
              className={`px-3 py-1 rounded-xl font-bold transition-all ${
                filterType === t
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 border border-slate-200'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="text-slate-500 font-mono text-[11px] shrink-0 font-medium">
          7 Nodes • 5 Edges (Active Graph)
        </div>
      </div>

      {/* Main Visualizer + Side Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* SVG Canvas (2 Cols) */}
        <div className="lg:col-span-2 bg-white border border-slate-200/80 rounded-2xl p-4 min-h-[460px] relative overflow-hidden shadow-2xs flex items-center justify-center">
          <svg className="w-full h-[420px]" viewBox="0 0 800 450">
            {/* Draw Edges */}
            {mockGraphEdges.map((edge) => {
              const src = nodePositions[edge.source];
              const tgt = nodePositions[edge.target];
              if (!src || !tgt) return null;

              return (
                <g key={edge.id}>
                  <line
                    x1={src.x}
                    y1={src.y}
                    x2={tgt.x}
                    y2={tgt.y}
                    className="stroke-slate-300 stroke-2 stroke-dasharray-[4]"
                  />
                  <text
                    x={(src.x + tgt.x) / 2}
                    y={(src.y + tgt.y) / 2 - 6}
                    fill="#64748b"
                    fontSize="10"
                    textAnchor="middle"
                    className="font-mono font-bold"
                  >
                    {edge.relationship}
                  </text>
                </g>
              );
            })}

            {/* Draw Nodes */}
            {filteredNodes.map((node) => {
              const pos = nodePositions[node.id] || { x: 300, y: 200 };
              const isSelected = selectedNode?.id === node.id;
              const colorClass = nodeColors[node.type] || 'fill-slate-800 stroke-slate-300';

              return (
                <g
                  key={node.id}
                  onClick={() => setSelectedNode(node)}
                  className="cursor-pointer transition-transform transform hover:scale-110"
                >
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={isSelected ? 26 : 22}
                    className={`${colorClass} stroke-2 shadow-md transition-all ${
                      isSelected ? 'stroke-slate-900 stroke-[3px]' : ''
                    }`}
                  />
                  <text
                    x={pos.x}
                    y={pos.y + 36}
                    fill="#1e293b"
                    fontSize="11"
                    fontWeight="bold"
                    textAnchor="middle"
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Node Properties Inspector (1 Col) */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-4 shadow-2xs text-xs">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Info className="w-4 h-4 text-slate-800" />
            <h3 className="font-bold text-sm text-slate-900">Entity Inspector</h3>
          </div>

          {selectedNode ? (
            <div className="space-y-4">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Entity Label</span>
                <div className="font-bold text-sm text-slate-900">{selectedNode.label}</div>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider mb-1">Entity Type</span>
                <span className="bg-slate-100 text-slate-800 border border-slate-200 px-2.5 py-0.5 rounded-full font-bold text-[10px]">
                  {selectedNode.type}
                </span>
              </div>

              <div className="space-y-2">
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Properties JSON</span>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 font-mono text-[11px] text-slate-800 overflow-x-auto">
                  {JSON.stringify(selectedNode.properties, null, 2)}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-slate-400 text-center py-12">Click a graph node to inspect entity relationships.</div>
          )}
        </div>
      </div>
    </div>
  );
};

