import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { GoogleGenAI, Type } from "@google/genai";

// --- Types & Schema ---

type EntityStatus = "undecided" | "micro" | "small" | "large";

interface Inventor {
  id: string;
  firstName: string;
  lastName: string;
  address: string;
  city: string;
  state: string;
  country: string;
  citizenship: string;
}

interface AppData {
  title: string;
  inventors: Inventor[];
  entityStatus: EntityStatus;
  priorityClaim: string;
  disclosure: {
    field: string;
    background: string;
    problem: string;
    solution: string;
    drawings: string;
  };
  generated: {
    abstract: string;
    claims: string;
    specification: string;
    filingInstructions: string;
  };
  review: {
    filesRead: boolean;
    validated: boolean;
  };
}

// Debug Log Interface
interface LogEntry {
  id: string;
  timestamp: Date;
  type: "PROMPT" | "RESPONSE" | "ERROR";
  content: string;
}

const INITIAL_DATA: AppData = {
  title: "",
  inventors: [
    {
      id: "inv-1",
      firstName: "",
      lastName: "",
      address: "",
      city: "",
      state: "",
      country: "US",
      citizenship: "US",
    },
  ],
  entityStatus: "undecided",
  priorityClaim: "",
  disclosure: {
    field: "",
    background: "",
    problem: "",
    solution: "",
    drawings: "",
  },
  generated: {
    abstract: "",
    claims: "",
    specification: "",
    filingInstructions: "",
  },
  review: {
    filesRead: false,
    validated: false,
  },
};

// --- Source Librarian (Simulated Data) ---

type SourceItem = {
  id: string;
  name: string;
  type: string;
  summary: string;
  mustHave?: string[];
  requiredFields?: string[];
  warnings?: string[];
};

const USPTO_SOURCES: SourceItem[] = [
  {
    id: "MPEP-600",
    name: "MPEP Chapter 600 - Parts, Form, and Content of Application",
    type: "Regulation",
    summary:
      "Defines the required sections: Title, Cross-Reference, Background, Summary, Brief Description of Drawings, Detailed Description, Claims, Abstract.",
    mustHave: ["Specification", "At least one Claim", "Abstract", "Drawings (if necessary)"],
  },
  {
    id: "AIA-14",
    name: "PTO/AIA/14 - Application Data Sheet (ADS)",
    type: "Form",
    summary:
      "Primary bibliographic data source. Must match the Specification exactly. Captures Inventor info, Applicant info, and Priority claims.",
    requiredFields: ["Inventor Legal Name", "Residence", "Mailing Address"],
  },
  {
    id: "SB-15A",
    name: "PTO/SB/15A - Certification of Micro Entity Status",
    type: "Form",
    summary:
      "Used to claim 80% fee reduction. Requires: Gross income limit (< 3x median household) AND limit of 4 prior applications.",
    warnings: ["Fraudulent certification can invalidate the patent."],
  },
];

// --- Components ---

function Header({ onToggleDebug, showDebug }: { onToggleDebug: () => void; showDebug: boolean }) {
  return (
    <header className="bg-slate-900 text-white p-4 shadow-md flex justify-between items-center z-40 relative">
      <div className="flex items-center gap-2">
        <svg
          className="w-8 h-8 text-blue-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
          />
        </svg>
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            PatentPro <span className="text-blue-400 font-light">Generator</span>
          </h1>
          <p className="text-xs text-slate-400">USPTO Nonprovisional Utility Application Assistant (Powered by Gemini 3.0 Pro)</p>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <button
          onClick={onToggleDebug}
          className={`p-2 rounded-full transition-colors ${
            showDebug ? "bg-slate-700 text-green-400 ring-2 ring-green-400/50" : "bg-slate-800 text-slate-400 hover:text-white"
          }`}
          title="Toggle Debug Console"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
          </svg>
        </button>
        <div className="text-xs font-mono bg-yellow-900/50 text-yellow-200 px-2 py-1 rounded border border-yellow-700">
          ⚠️ NOT LEGAL ADVICE
        </div>
      </div>
    </header>
  );
}

function SectionHeading({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="mb-6 border-b border-slate-200 pb-2">
      <h2 className="text-2xl font-bold text-slate-800">{title}</h2>
      <p className="text-sm text-slate-500">{desc}</p>
    </div>
  );
}

function SourceCard({ source }: { source: SourceItem }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between mb-2">
        <h3 className="font-semibold text-slate-800 text-sm">{source.name}</h3>
        <span
          className={`text-xs px-2 py-0.5 rounded-full ${
            source.type === "Form"
              ? "bg-purple-100 text-purple-700"
              : "bg-blue-100 text-blue-700"
          }`}
        >
          {source.type}
        </span>
      </div>
      <p className="text-xs text-slate-600 mb-3">{source.summary}</p>
      {source.mustHave && (
        <div className="mb-2">
          <span className="text-xs font-bold text-slate-700 block">Must Include:</span>
          <ul className="list-disc list-inside text-xs text-slate-500 ml-1">
            {source.mustHave.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      {source.warnings && (
        <div className="bg-red-50 p-2 rounded border border-red-100">
          <span className="text-xs font-bold text-red-700 block">Warning:</span>
          <p className="text-xs text-red-600">{source.warnings[0]}</p>
        </div>
      )}
    </div>
  );
}

function DebugConsole({ logs, isOpen, onClose }: { logs: LogEntry[], isOpen: boolean, onClose: () => void }) {
  const bottomRef = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    if (isOpen) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs, isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed bottom-4 right-4 w-[600px] h-[600px] bg-slate-900 shadow-2xl rounded-lg border border-slate-700 flex flex-col z-50 animate-in slide-in-from-bottom-10 fade-in duration-200">
      <div className="flex items-center justify-between p-3 border-b border-slate-700 bg-slate-800 rounded-t-lg">
        <div className="flex items-center gap-2">
           <div className="w-3 h-3 rounded-full bg-red-500"></div>
           <div className="w-3 h-3 rounded-full bg-yellow-500"></div>
           <div className="w-3 h-3 rounded-full bg-green-500"></div>
           <span className="ml-2 text-xs font-mono text-slate-300">GenAI Live Stream Debugger</span>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-white">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-4 font-mono text-xs">
        {logs.length === 0 && (
          <div className="text-slate-500 italic text-center mt-10">No interactions yet...</div>
        )}
        {logs.map((log) => (
          <div key={log.id} className="flex flex-col gap-1">
             <div className="flex items-center gap-2 opacity-50">
               <span className={`uppercase font-bold ${log.type === 'PROMPT' ? 'text-blue-400' : log.type === 'ERROR' ? 'text-red-400' : 'text-green-400'}`}>
                 {log.type}
               </span>
               <span className="text-slate-500">{log.timestamp.toLocaleTimeString()}</span>
             </div>
             <div className={`p-2 rounded border break-words whitespace-pre-wrap max-h-60 overflow-y-auto custom-scrollbar ${
               log.type === 'PROMPT' ? 'bg-slate-800 border-slate-700 text-slate-300' : 
               log.type === 'ERROR' ? 'bg-red-900/20 border-red-900/50 text-red-200' : 
               'bg-slate-950 border-slate-800 text-green-300'
             }`}>
               {log.content}
             </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}

function WizardNav({
  steps,
  currentStep,
  setStep,
  completeness,
}: {
  steps: string[];
  currentStep: number;
  setStep: (n: number) => void;
  completeness: number;
}) {
  return (
    <div className="w-64 bg-white border-r border-slate-200 flex-shrink-0 min-h-screen hidden md:block">
      <div className="p-6">
        <div className="mb-6">
          <div className="flex justify-between text-xs font-semibold text-slate-500 mb-1">
            <span>Readiness</span>
            <span>{Math.round(completeness)}%</span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-2">
            <div
              className={`h-2 rounded-full transition-all duration-500 ${
                completeness === 100 ? "bg-green-500" : "bg-blue-600"
              }`}
              style={{ width: `${completeness}%` }}
            ></div>
          </div>
        </div>

        <nav className="space-y-1">
          {steps.map((step, idx) => {
            const isActive = currentStep === idx;
            const isPast = currentStep > idx;
            return (
              <button
                key={idx}
                onClick={() => setStep(idx)}
                className={`w-full text-left px-3 py-2 rounded-md text-sm font-medium transition-colors flex items-center gap-3 ${
                  isActive
                    ? "bg-blue-50 text-blue-700 border-l-4 border-blue-600"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`flex items-center justify-center w-5 h-5 rounded-full text-xs border ${
                    isActive
                      ? "border-blue-600 bg-blue-600 text-white"
                      : isPast
                      ? "border-green-500 bg-green-500 text-white"
                      : "border-slate-300 text-slate-400"
                  }`}
                >
                  {isPast ? "✓" : idx + 1}
                </span>
                {step}
              </button>
            );
          })}
        </nav>
      </div>
      <div className="p-6 border-t border-slate-100">
        <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
          Attachments
        </h4>
        <div className="space-y-2">
          {USPTO_SOURCES.map((s) => (
            <div key={s.id} className="text-xs text-slate-500 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-300"></span>
              {s.id}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// --- Main Application ---

const App = () => {
  const [step, setStep] = useState(0);
  const [data, setData] = useState<AppData>(INITIAL_DATA);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Debug State
  const [showDebug, setShowDebug] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const addLog = (type: LogEntry['type'], content: string) => {
    const id = Math.random().toString(36).substring(7);
    setLogs(prev => [...prev, { id, timestamp: new Date(), type, content }]);
    return id;
  };

  const updateLog = (id: string, newContentChunk: string) => {
    setLogs(prev => prev.map(log => 
      log.id === id ? { ...log, content: log.content + newContentChunk } : log
    ));
  };

  const steps = [
    "Source Review",
    "Bibliographic Data",
    "Entity Status",
    "Invention Disclosure",
    "Drafting Assistant",
    "Package & Export",
  ];

  // Calculate completeness score
  const completeness = React.useMemo(() => {
    let score = 0;
    if (data.review.filesRead) score += 10;
    if (data.title.length > 5) score += 10;
    if (data.inventors[0].lastName) score += 10;
    if (data.entityStatus !== "undecided") score += 10;
    if (data.disclosure.background.length > 50) score += 10;
    if (data.disclosure.solution.length > 50) score += 10;
    if (data.generated.specification) score += 20;
    if (data.generated.claims) score += 10;
    if (data.generated.abstract) score += 10;
    return Math.min(score, 100);
  }, [data]);

  const updateDisclosure = (field: keyof AppData["disclosure"], value: string) => {
    setData((prev) => ({
      ...prev,
      disclosure: { ...prev.disclosure, [field]: value },
    }));
  };

  const updateInventor = (idx: number, field: keyof Inventor, value: string) => {
    setData((prev) => {
      const newInventors = [...prev.inventors];
      newInventors[idx] = { ...newInventors[idx], [field]: value };
      return { ...prev, inventors: newInventors };
    });
  };

  // --- File Upload & Analysis ---
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!process.env.API_KEY) {
      setError("API Key is missing. Please configure the environment to use this feature.");
      return;
    }

    setIsImporting(true);
    setError(null);
    setShowDebug(true); // Auto-open debug on action

    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      
      try {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        
        const extractionPrompt = `
          Analyze the following invention description and extraction unstructured data into a structured JSON format for a patent application.
          
          Target JSON Structure:
          {
            "title": "Invention Title",
            "inventors": [
              { 
                "firstName": "First Name", 
                "lastName": "Last Name", 
                "address": "Street Address", 
                "city": "City", 
                "state": "State", 
                "country": "Country Code (2 letters, e.g. US)", 
                "citizenship": "Country Code (2 letters, e.g. US)" 
              }
            ],
            "entityStatus": "undecided", // valid values: "large", "small", "micro", "undecided"
            "disclosure": {
              "field": "Field of the Invention",
              "background": "Background of the invention including prior art problems",
              "problem": "Specific technical problem solved",
              "solution": "Detailed technical solution",
              "drawings": "Brief description of drawings/figures if mentioned"
            }
          }

          Rules:
          - Extract as much detail as possible from the text.
          - If a field is missing in the text, leave it as an empty string (or empty array for inventors if none found).
          - Infer "field" and "problem" if not explicitly stated.
          - For "entityStatus", look for keywords like "small entity", "micro entity", "university", "individual". Default to "undecided".

          Input Text:
          ${text.substring(0, 100000)} // Increased limit for Pro model
        `;

        addLog("PROMPT", extractionPrompt);
        const logId = addLog("RESPONSE", "");

        const responseStream = await ai.models.generateContentStream({
            model: "gemini-3-pro-preview", // Upgraded for better extraction logic
            contents: extractionPrompt,
            config: {
                thinkingConfig: {
                    thinkingBudget: 2048, // Enable thinking to improve extraction accuracy
                },
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        title: { type: Type.STRING },
                        inventors: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    firstName: { type: Type.STRING },
                                    lastName: { type: Type.STRING },
                                    address: { type: Type.STRING },
                                    city: { type: Type.STRING },
                                    state: { type: Type.STRING },
                                    country: { type: Type.STRING },
                                    citizenship: { type: Type.STRING }
                                }
                            }
                        },
                        entityStatus: { type: Type.STRING }, 
                        disclosure: {
                            type: Type.OBJECT,
                            properties: {
                                field: { type: Type.STRING },
                                background: { type: Type.STRING },
                                problem: { type: Type.STRING },
                                solution: { type: Type.STRING },
                                drawings: { type: Type.STRING }
                            }
                        }
                    }
                }
            }
        });

        let fullText = "";
        for await (const chunk of responseStream) {
            const chunkText = chunk.text || "";
            fullText += chunkText;
            updateLog(logId, chunkText);
        }

        if (fullText) {
             const parsed = JSON.parse(fullText);
             // Merge with existing structure to ensure types safety
             setData(prev => ({
                 ...prev,
                 title: parsed.title || prev.title,
                 // Ensure at least one empty inventor if none found, or map correctly
                 inventors: (parsed.inventors && parsed.inventors.length > 0) ? parsed.inventors.map((inv: any, i: number) => ({
                     id: `inv-${i+1}`,
                     firstName: inv.firstName || "",
                     lastName: inv.lastName || "",
                     address: inv.address || "",
                     city: inv.city || "",
                     state: inv.state || "",
                     country: inv.country || "US",
                     citizenship: inv.citizenship || "US"
                 })) : prev.inventors,
                 entityStatus: ["large", "small", "micro"].includes(parsed.entityStatus) ? parsed.entityStatus as EntityStatus : "undecided",
                 disclosure: {
                     field: parsed.disclosure?.field || prev.disclosure.field,
                     background: parsed.disclosure?.background || prev.disclosure.background,
                     problem: parsed.disclosure?.problem || prev.disclosure.problem,
                     solution: parsed.disclosure?.solution || prev.disclosure.solution,
                     drawings: parsed.disclosure?.drawings || prev.disclosure.drawings,
                 }
             }));
        }

      } catch (err: any) {
        const errorMsg = "Failed to process file: " + err.message;
        setError(errorMsg);
        addLog("ERROR", errorMsg);
      } finally {
        setIsImporting(false);
      }
    };
    reader.readAsText(file);
  };

  // --- GenAI Interaction ---

  const generatePatentDraft = async () => {
    if (!process.env.API_KEY) {
      setError("API Key is missing. Please configure the environment.");
      return;
    }

    setIsGenerating(true);
    setError(null);
    setShowDebug(true); // Auto-open debug on action

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      
      const prompt = `
        You are an expert US Patent Attorney.
        Your task is to draft a USPTO Nonprovisional Utility Patent Application based on the user's invention disclosure.
        
        Strict Adherence Rules:
        1. Use formal patent language (e.g., "embodiment," "comprising," "wherein").
        2. Do NOT hallucinate facts not present in the disclosure.
        3. Structure the output into clear sections: Abstract, Specification (Background, Brief Summary, Detailed Description), and Claims.
        4. Claims must include at least 1 independent claim and 3 dependent claims.
        
        Input Data:
        Title: ${data.title}
        Field of Invention: ${data.disclosure.field}
        Background/Prior Art Problems: ${data.disclosure.background}
        Problem Solved: ${data.disclosure.problem}
        Detailed Solution: ${data.disclosure.solution}
        Drawings Description: ${data.disclosure.drawings}
        
        Output Format:
        Return a valid JSON object with the following keys:
        - "abstract": string (under 150 words)
        - "claims": string (numbered list)
        - "specification": string (Markdown formatted, including Background, Summary, Description of Drawings, Detailed Description)
        - "filing_instructions": string (Markdown list of specific steps for the user to file this)
      `;

      addLog("PROMPT", prompt);
      const logId = addLog("RESPONSE", "");

      const responseStream = await ai.models.generateContentStream({
        model: "gemini-3-pro-preview", // Upgraded to Pro for complex text generation
        contents: prompt,
        config: {
          thinkingConfig: {
              thinkingBudget: 4096, // Significant budget for "thinking hard" about the patent structure before generating JSON
          },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              abstract: { type: Type.STRING },
              claims: { type: Type.STRING },
              specification: { type: Type.STRING },
              filing_instructions: { type: Type.STRING },
            },
          },
        },
      });

      let fullText = "";
      for await (const chunk of responseStream) {
        const chunkText = chunk.text || "";
        fullText += chunkText;
        updateLog(logId, chunkText);
      }
      
      if (!fullText) {
          throw new Error("No output generated");
      }
      
      const parsed = JSON.parse(fullText);

      setData((prev) => ({
        ...prev,
        generated: {
          abstract: parsed.abstract,
          claims: parsed.claims,
          specification: parsed.specification,
          filingInstructions: parsed.filing_instructions,
        },
      }));
    } catch (err: any) {
      const errorMsg = "Generation failed: " + err.message;
      setError(errorMsg);
      addLog("ERROR", errorMsg);
    } finally {
      setIsGenerating(false);
    }
  };

  const downloadPackage = () => {
    // Simulate ZIP creation by creating a JSON manifest that could be processed by a backend or a client-side zipper
    const manifest = {
      manifestVersion: "1.0",
      project: data.title,
      timestamp: new Date().toISOString(),
      completeness: completeness,
      files: [
        { name: "specification.md", content: data.generated.specification },
        { name: "claims.txt", content: data.generated.claims },
        { name: "abstract.txt", content: data.generated.abstract },
        { name: "filing_instructions.md", content: data.generated.filingInstructions },
        { name: "form_data_ADS.json", content: JSON.stringify({
            form: "AIA/14",
            inventors: data.inventors,
            title: data.title,
            entityStatus: data.entityStatus
          }, null, 2) 
        },
        { name: "audit_report.json", content: JSON.stringify({
            valid: completeness === 100,
            warnings: completeness < 100 ? ["Application incomplete"] : []
          }, null, 2) 
        }
      ]
    };

    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `USPTO_Package_${data.title.replace(/\s+/g, "_")}_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // --- Step Content Renderers ---

  const renderStepContent = () => {
    switch (step) {
      case 0: // Source Review
        return (
          <div className="space-y-6 animate-fadeIn">
            <SectionHeading
              title="Source Review & Requirements"
              desc="Review the authoritative sources and procedural rules before beginning."
            />
            <div className="bg-blue-50 border-l-4 border-blue-500 p-4 mb-6">
              <h3 className="font-bold text-blue-800 text-sm">Mandatory Review</h3>
              <p className="text-sm text-blue-700 mt-1">
                You must acknowledge the rules derived from the MPEP and official forms.
                This application generates documents based on these rules.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4">
              {USPTO_SOURCES.map((source) => (
                <React.Fragment key={source.id}>
                  <SourceCard source={source} />
                </React.Fragment>
              ))}
            </div>
            <div className="mt-8 flex items-center gap-3 bg-white p-4 rounded border border-slate-200">
              <input
                type="checkbox"
                id="ack"
                className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
                checked={data.review.filesRead}
                onChange={(e) =>
                  setData((prev) => ({
                    ...prev,
                    review: { ...prev.review, filesRead: e.target.checked },
                  }))
                }
              />
              <label htmlFor="ack" className="text-sm font-medium text-slate-700">
                I have read the source summaries and understand that this tool does not provide legal advice.
              </label>
            </div>
          </div>
        );

      case 1: // Bibliographic Data
        return (
          <div className="space-y-6">
            <SectionHeading
              title="Bibliographic Data"
              desc="Information required for the Application Data Sheet (ADS)."
            />

            <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-4 mb-8">
               <h3 className="text-sm font-bold text-indigo-800 mb-2 flex items-center gap-2">
                 <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                 Auto-Fill from Description
               </h3>
               <p className="text-xs text-indigo-700 mb-3">
                 Have a rough draft or notes? Upload a text file (.txt, .md) and we'll extract the details for you using AI Analysis.
               </p>
               <div className="flex items-center gap-3">
                 <label className={`relative cursor-pointer bg-white border border-indigo-300 rounded px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 transition-colors ${isImporting ? 'opacity-50 cursor-wait' : ''}`}>
                    <span>{isImporting ? 'Thinking & Analyzing...' : 'Choose File'}</span>
                    <input type="file" className="hidden" accept=".txt,.md,.json" onChange={handleFileUpload} disabled={isImporting} />
                 </label>
                 {isImporting && <span className="text-xs text-indigo-500 animate-pulse">Processing file with Gemini 3.0 Pro...</span>}
               </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Title of Invention
                </label>
                <input
                  type="text"
                  className="w-full border-slate-300 rounded-md shadow-sm focus:border-blue-500 focus:ring-blue-500 p-2 border"
                  placeholder="e.g., Method and Apparatus for Solar Energy Capture"
                  value={data.title}
                  onChange={(e) => setData({ ...data, title: e.target.value })}
                />
                <p className="text-xs text-slate-500 mt-1">
                  Must be descriptive and technically accurate (MPEP 606).
                </p>
              </div>

              <div className="border-t border-slate-200 pt-4 mt-6">
                <h3 className="text-md font-semibold text-slate-800 mb-4">Inventor 1 (Primary)</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">First Name</label>
                    <input
                      type="text"
                      className="w-full border-slate-300 rounded p-2 text-sm border"
                      value={data.inventors[0].firstName}
                      onChange={(e) => updateInventor(0, "firstName", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Last Name</label>
                    <input
                      type="text"
                      className="w-full border-slate-300 rounded p-2 text-sm border"
                      value={data.inventors[0].lastName}
                      onChange={(e) => updateInventor(0, "lastName", e.target.value)}
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Mailing Address
                    </label>
                    <input
                      type="text"
                      className="w-full border-slate-300 rounded p-2 text-sm border"
                      value={data.inventors[0].address}
                      onChange={(e) => updateInventor(0, "address", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">City</label>
                    <input
                      type="text"
                      className="w-full border-slate-300 rounded p-2 text-sm border"
                      value={data.inventors[0].city}
                      onChange={(e) => updateInventor(0, "city", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">State</label>
                    <input
                      type="text"
                      className="w-full border-slate-300 rounded p-2 text-sm border"
                      value={data.inventors[0].state}
                      onChange={(e) => updateInventor(0, "state", e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        );

      case 2: // Entity Status
        return (
          <div className="space-y-6">
            <SectionHeading
              title="Entity Status Determination"
              desc="Determine your filing status for fee calculation (Large, Small, or Micro)."
            />
            <div className="space-y-4">
              <div
                className={`border p-4 rounded-lg cursor-pointer transition-all ${
                  data.entityStatus === "large"
                    ? "border-blue-500 bg-blue-50 ring-2 ring-blue-200"
                    : "border-slate-200 hover:border-slate-300"
                }`}
                onClick={() => setData({ ...data, entityStatus: "large" })}
              >
                <div className="font-semibold text-slate-800">Large Entity</div>
                <div className="text-sm text-slate-500">
                  Standard fees apply. Corporations with {">"} 500 employees.
                </div>
              </div>

              <div
                className={`border p-4 rounded-lg cursor-pointer transition-all ${
                  data.entityStatus === "small"
                    ? "border-blue-500 bg-blue-50 ring-2 ring-blue-200"
                    : "border-slate-200 hover:border-slate-300"
                }`}
                onClick={() => setData({ ...data, entityStatus: "small" })}
              >
                <div className="font-semibold text-slate-800">Small Entity</div>
                <div className="text-sm text-slate-500">
                  60% fee reduction. Individuals, small businesses ({'<'} 500 employees), or non-profits.
                </div>
              </div>

              <div
                className={`border p-4 rounded-lg cursor-pointer transition-all ${
                  data.entityStatus === "micro"
                    ? "border-blue-500 bg-blue-50 ring-2 ring-blue-200"
                    : "border-slate-200 hover:border-slate-300"
                }`}
                onClick={() => setData({ ...data, entityStatus: "micro" })}
              >
                <div className="font-semibold text-slate-800">Micro Entity</div>
                <div className="text-sm text-slate-500">
                  80% fee reduction. Must qualify as Small Entity AND (Gross Income limit AND {"<"} 4 prior apps).
                </div>
              </div>
            </div>
          </div>
        );

      case 3: // Invention Disclosure
        return (
          <div className="space-y-6">
            <SectionHeading
              title="Invention Disclosure"
              desc="Provide the technical facts. The Drafting Assistant will use this to write the legal specification."
            />
            <div className="space-y-5">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">
                  Field of Invention
                </label>
                <input
                  className="w-full border-slate-300 rounded-md border p-2 text-sm"
                  placeholder="e.g., Renewable Energy, specifically Photovoltaic Cells"
                  value={data.disclosure.field}
                  onChange={(e) => updateDisclosure("field", e.target.value)}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">
                  Background & Prior Art Issues
                </label>
                <textarea
                  className="w-full border-slate-300 rounded-md border p-2 text-sm h-24"
                  placeholder="What currently exists? What are the limitations or problems with current solutions?"
                  value={data.disclosure.background}
                  onChange={(e) => updateDisclosure("background", e.target.value)}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">
                  The Problem Solved
                </label>
                <textarea
                  className="w-full border-slate-300 rounded-md border p-2 text-sm h-24"
                  placeholder="What specific technical problem does your invention solve?"
                  value={data.disclosure.problem}
                  onChange={(e) => updateDisclosure("problem", e.target.value)}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">
                  Detailed Solution (The "Embodiment")
                </label>
                <textarea
                  className="w-full border-slate-300 rounded-md border p-2 text-sm h-48"
                  placeholder="Describe the invention in detail. How does it work? What are the components? How are they connected? Be as specific as possible."
                  value={data.disclosure.solution}
                  onChange={(e) => updateDisclosure("solution", e.target.value)}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">
                  Drawings Description
                </label>
                <textarea
                  className="w-full border-slate-300 rounded-md border p-2 text-sm h-24"
                  placeholder="Describe the figures you have (e.g., Fig 1 is a schematic, Fig 2 is a flowchart)."
                  value={data.disclosure.drawings}
                  onChange={(e) => updateDisclosure("drawings", e.target.value)}
                />
              </div>
            </div>
          </div>
        );

      case 4: // Drafting Assistant
        return (
          <div className="space-y-6">
            <SectionHeading
              title="Drafting Assistant"
              desc="Generate the Specification, Claims, and Abstract using GenAI."
            />
            
            {!data.generated.specification ? (
               <div className="bg-slate-50 border border-slate-200 rounded-lg p-8 text-center">
                 <div className="mb-4 text-slate-600">
                   Ready to convert your invention disclosure into a formal patent application?
                 </div>
                 <button
                    onClick={generatePatentDraft}
                    disabled={isGenerating || data.disclosure.solution.length < 50}
                    className={`px-6 py-3 rounded-md font-medium text-white shadow-sm transition-all ${
                      isGenerating
                        ? "bg-blue-400 cursor-wait"
                        : data.disclosure.solution.length < 50
                        ? "bg-slate-300 cursor-not-allowed"
                        : "bg-blue-600 hover:bg-blue-700"
                    }`}
                  >
                    {isGenerating ? (
                      <span className="flex items-center gap-2">
                        <svg className="animate-spin h-5 w-5 text-white" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Thinking & Drafting...
                      </span>
                    ) : (
                      "Generate Application Package"
                    )}
                  </button>
                  {error && <div className="mt-4 text-red-600 text-sm">{error}</div>}
                  {data.disclosure.solution.length < 50 && (
                    <div className="mt-2 text-xs text-amber-600">
                      Disclosure too short. Please add more detail in the previous step.
                    </div>
                  )}
               </div>
            ) : (
              <div className="space-y-4">
                 <div className="flex gap-2 mb-4 bg-green-50 p-3 rounded border border-green-200 text-green-800 text-sm items-center">
                    <span>✓ Draft successfully generated. Please review carefully.</span>
                    <button 
                      onClick={generatePatentDraft} 
                      className="ml-auto text-xs underline text-green-700 hover:text-green-900"
                    >
                      Regenerate
                    </button>
                 </div>

                 <div className="border rounded-md overflow-hidden">
                    <div className="bg-slate-100 px-4 py-2 border-b text-xs font-semibold text-slate-600">Abstract</div>
                    <textarea 
                      className="w-full p-4 text-sm font-mono h-32 focus:outline-none"
                      value={data.generated.abstract}
                      onChange={(e) => setData(prev => ({...prev, generated: {...prev.generated, abstract: e.target.value}}))}
                    />
                 </div>

                 <div className="border rounded-md overflow-hidden">
                    <div className="bg-slate-100 px-4 py-2 border-b text-xs font-semibold text-slate-600">Claims</div>
                    <textarea 
                      className="w-full p-4 text-sm font-mono h-64 focus:outline-none"
                      value={data.generated.claims}
                      onChange={(e) => setData(prev => ({...prev, generated: {...prev.generated, claims: e.target.value}}))}
                    />
                 </div>

                 <div className="border rounded-md overflow-hidden">
                    <div className="bg-slate-100 px-4 py-2 border-b text-xs font-semibold text-slate-600">Full Specification (Markdown)</div>
                    <textarea 
                      className="w-full p-4 text-sm font-mono h-96 focus:outline-none"
                      value={data.generated.specification}
                      onChange={(e) => setData(prev => ({...prev, generated: {...prev.generated, specification: e.target.value}}))}
                    />
                 </div>
              </div>
            )}
          </div>
        );

      case 5: // Package & Export
        return (
          <div className="space-y-6">
            <SectionHeading
              title="Package & Export"
              desc="Validate and download your submission package."
            />
            
            <div className="bg-white border rounded-lg shadow-sm divide-y">
               <div className="p-4 flex justify-between items-center">
                  <div>
                    <div className="font-semibold text-slate-800">Application Completeness</div>
                    <div className="text-xs text-slate-500">Based on required fields and generated content</div>
                  </div>
                  <div className={`text-xl font-bold ${completeness === 100 ? "text-green-600" : "text-amber-600"}`}>
                    {Math.round(completeness)}%
                  </div>
               </div>
               
               <div className="p-4 space-y-2">
                  <div className="text-sm font-semibold text-slate-700 mb-2">Validation Report</div>
                  {completeness < 100 ? (
                    <ul className="space-y-1">
                       {!data.review.filesRead && <li className="text-sm text-red-500 flex gap-2"><span>×</span> Acknowledge Source Review</li>}
                       {!data.title && <li className="text-sm text-red-500 flex gap-2"><span>×</span> Enter Invention Title</li>}
                       {!data.inventors[0].lastName && <li className="text-sm text-red-500 flex gap-2"><span>×</span> Enter Inventor Details</li>}
                       {data.entityStatus === 'undecided' && <li className="text-sm text-red-500 flex gap-2"><span>×</span> Select Entity Status</li>}
                       {!data.generated.specification && <li className="text-sm text-red-500 flex gap-2"><span>×</span> Generate Specification</li>}
                    </ul>
                  ) : (
                    <div className="text-green-600 text-sm flex gap-2">
                       <span>✓</span> All checks passed. Ready for export.
                    </div>
                  )}
               </div>

               <div className="p-4 bg-slate-50">
                  <button
                    onClick={downloadPackage}
                    disabled={completeness < 50} // Allow Draft export if partially complete
                    className={`w-full py-3 rounded-md font-medium text-white shadow-sm flex items-center justify-center gap-2 ${
                      completeness < 50 
                      ? "bg-slate-300 cursor-not-allowed" 
                      : completeness === 100 
                        ? "bg-green-600 hover:bg-green-700" 
                        : "bg-amber-500 hover:bg-amber-600"
                    }`}
                  >
                     <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                     </svg>
                     {completeness === 100 ? "Download Final Submission Package" : "Download Draft Package (Incomplete)"}
                  </button>
                  {completeness < 100 && completeness >= 50 && (
                     <p className="text-xs text-center text-amber-600 mt-2">
                       Warning: Package contains incomplete sections. Use for draft review only.
                     </p>
                  )}
               </div>
            </div>

            {data.generated.filingInstructions && (
               <div className="mt-8">
                 <h3 className="font-semibold text-slate-800 mb-3">Filing Instructions Preview</h3>
                 <div className="bg-white border p-4 rounded text-sm text-slate-600 max-h-60 overflow-y-auto whitespace-pre-wrap">
                    {data.generated.filingInstructions}
                 </div>
               </div>
            )}
          </div>
        );
      
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Header onToggleDebug={() => setShowDebug(s => !s)} showDebug={showDebug} />
      <div className="flex flex-1 max-w-7xl mx-auto w-full relative">
        <WizardNav
          steps={steps}
          currentStep={step}
          setStep={setStep}
          completeness={completeness}
        />
        <main className="flex-1 p-6 md:p-12 overflow-y-auto">
          {renderStepContent()}

          <div className="mt-12 flex justify-between border-t border-slate-200 pt-6">
            <button
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0}
              className="px-4 py-2 border border-slate-300 rounded-md text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Back
            </button>
            <button
              onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))}
              disabled={step === steps.length - 1}
              className="px-4 py-2 bg-slate-800 text-white rounded-md text-sm font-medium hover:bg-slate-900 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Next Step
            </button>
          </div>
        </main>
        
        {/* Debug Console Overlay */}
        <DebugConsole logs={logs} isOpen={showDebug} onClose={() => setShowDebug(false)} />
      </div>
    </div>
  );
};

const root = createRoot(document.getElementById("root")!);
root.render(<App />);