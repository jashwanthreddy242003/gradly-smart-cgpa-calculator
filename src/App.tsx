import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Plus, 
  Trash2, 
  Download, 
  Moon, 
  Sun, 
  ChevronDown, 
  ChevronUp, 
  BarChart3, 
  Calculator, 
  GraduationCap, 
  Info,
  RotateCcw,
  BookOpen,
  User,
  LogOut,
  Settings,
  History,
  TrendingUp,
  Star,
  Target,
  ArrowRight,
  ShieldCheck,
  LayoutDashboard,
  Printer,
  FileSpreadsheet
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import * as ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar
} from 'recharts';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { Analytics } from '@vercel/analytics/react';

// Firebase Imports
import { 
  auth, 
  db, 
  signInWithGoogle 
} from './lib/firebase';
import { 
  onAuthStateChanged, 
  signOut, 
  User as FirebaseUser 
} from 'firebase/auth';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  doc, 
  setDoc, 
  deleteDoc, 
  updateDoc, 
  serverTimestamp,
  orderBy
} from 'firebase/firestore';

import { cn } from './lib/utils';

// --- Constants & Types ---

const GRADE_POINTS: Record<string, number> = {
  'O': 10,
  'A+': 9,
  'A': 8,
  'B+': 7,
  'B': 6,
  'C': 5,
  'F': 0,
};

interface Subject {
  id: string;
  name: string;
  grade: string;
  credits: string; 
}

interface Semester {
  id: string;
  userId: string;
  name: string;
  year: string;
  subjects: Subject[];
  gpa: number;
  included: boolean;
  updatedAt?: any;
  createdAt: number;
}

interface UserProfile {
  id: string;
  name: string;
  email: string;
  photoURL: string;
  targetGPA: number;
}

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

// --- Error Handler ---

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// --- Main Components ---

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'calculator' | 'analytics' | 'profile'>('calculator');
  const [isExporting, setIsExporting] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('theme') === 'dark' || 
             (!localStorage.getItem('theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    }
    return false;
  });

  const [newlyAddedId, setNewlyAddedId] = useState<string | null>(null);

  const appRef = useRef<HTMLDivElement>(null);

  // --- Auth & Data Sync ---

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (!u) {
        setSemesters([]);
        setUserProfile(null);
        setLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) return;

    // Sync User Profile
    const userDocRef = doc(db, 'users', user.uid);
    const unsubUser = onSnapshot(userDocRef, (snap) => {
      if (snap.exists()) {
        setUserProfile(snap.data() as UserProfile);
      } else {
        // Create initial profile
        const newProfile = {
          id: user.uid,
          name: user.displayName || 'Student',
          email: user.email || '',
          photoURL: user.photoURL || '',
          targetGPA: 8.5
        };
        setDoc(userDocRef, { ...newProfile, updatedAt: serverTimestamp() })
          .catch(e => handleFirestoreError(e, OperationType.WRITE, `users/${user.uid}`));
      }
    }, (e) => handleFirestoreError(e, OperationType.GET, `users/${user.uid}`));

    // Sync Semesters
    const q = query(
      collection(db, 'semesters'), 
      where('userId', '==', user.uid)
    );
    const unsubSem = onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => ({ ...d.data(), id: d.id } as Semester));
      setSemesters(data);
      setLoading(false);
    }, (e) => handleFirestoreError(e, OperationType.GET, 'semesters'));

    return () => {
      unsubUser();
      unsubSem();
    };
  }, [user]);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  // --- Calculations ---

  const YEAR_ORDER = ['First Year', 'Second Year', 'Third Year', 'Fourth Year', 'Fifth Year'];
  const SEM_ORDER = ['I-Sem', 'II-Sem', 'III-Sem'];

  const sortedSemesters = useMemo(() => {
    return [...semesters].sort((a, b) => {
      const aYearIdx = YEAR_ORDER.indexOf(a.year);
      const bYearIdx = YEAR_ORDER.indexOf(b.year);
      if (aYearIdx !== bYearIdx) return aYearIdx - bYearIdx;
      
      const aSemIdx = SEM_ORDER.indexOf(a.name);
      const bSemIdx = SEM_ORDER.indexOf(b.name);
      return aSemIdx - bSemIdx;
    });
  }, [semesters]);

  const semesterResults = useMemo(() => {
    return sortedSemesters.map(sem => {
      let totalPoints = 0;
      let totalCredits = 0;
      sem.subjects.forEach((sub: any) => {
        const c = parseFloat(sub.credits) || 0;
        totalPoints += c * (GRADE_POINTS[sub.grade] || 0);
        totalCredits += c;
      });
      const gpa = totalCredits > 0 ? parseFloat((totalPoints / totalCredits).toFixed(2)) : 0;
      return { ...sem, gpa, name: `${sem.year} - ${sem.name}` };
    });
  }, [sortedSemesters]);

  const stats = useMemo(() => {
    const included = semesters.filter(s => s.included);
    const totalCredits = included.reduce((acc, sem) => 
      acc + sem.subjects.reduce((sAcc, sub) => sAcc + (parseFloat(sub.credits) || 0), 0), 0
    );
    const totalPoints = included.reduce((acc, sem) => 
      acc + sem.subjects.reduce((sAcc, sub) => 
        sAcc + ((parseFloat(sub.credits) || 0) * (GRADE_POINTS[sub.grade] || 0)), 0
      ), 0
    );
    const cgpa = totalCredits > 0 ? (totalPoints / totalCredits) : 0;
    const percentage = cgpa * 9.5;

    return {
      cgpa: parseFloat(cgpa.toFixed(2)),
      totalCredits,
      totalPoints,
      percentage: parseFloat(percentage.toFixed(2)),
      semCount: included.length,
      targetDiff: userProfile ? parseFloat((userProfile.targetGPA - cgpa).toFixed(2)) : 0
    };
  }, [semesters, userProfile]);

  // --- Actions ---

  const handleLogin = async () => {
    try {
      await signInWithGoogle();
    } catch (e) {
      console.error(e);
    }
  };

  const handleLogout = () => signOut(auth);

  const addSemester = async () => {
    if (!user) return;
    
    // Sort semesters to find the "latest" one academically
    const yearOrder = ['First Year', 'Second Year', 'Third Year', 'Fourth Year', 'Fifth Year'];
    const currentSemesters = [...semesters].sort((a, b) => {
      const yearDiff = yearOrder.indexOf(b.year) - yearOrder.indexOf(a.year);
      if (yearDiff !== 0) return yearDiff;
      return b.name.localeCompare(a.name); // II-Sem comes before I-Sem in desc
    });

    const lastSem = currentSemesters[0];
    let nextYear = 'First Year';
    let nextName = 'I-Sem';

    if (lastSem) {
      if (lastSem.name === 'I-Sem') {
        nextYear = lastSem.year;
        nextName = 'II-Sem';
      } else {
        const nextYearIdx = yearOrder.indexOf(lastSem.year) + 1;
        nextYear = yearOrder[Math.min(nextYearIdx, yearOrder.length - 1)];
        nextName = 'I-Sem';
      }
    }

    const id = Math.random().toString(36).substr(2, 9);
    const initialSubjects = Array.from({ length: 7 }, (_, i) => ({ 
      id: `s${i}-${Math.random().toString(36).substr(2, 5)}`, 
      name: '', 
      grade: 'O', 
      credits: '4' 
    }));

    const nextSem = {
      id,
      userId: user.uid,
      name: nextName,
      year: nextYear,
      subjects: initialSubjects,
      gpa: 10,
      included: true,
      updatedAt: serverTimestamp(),
      createdAt: Date.now()
    };
    try {
      await setDoc(doc(db, 'semesters', id), nextSem);
      setNewlyAddedId(id);
      setActiveTab('calculator');
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `semesters/${id}`);
    }
  };

  const updateSemester = async (id: string, updates: Partial<Semester>) => {
    try {
      await updateDoc(doc(db, 'semesters', id), { ...updates, updatedAt: serverTimestamp() });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `semesters/${id}`);
    }
  };

  const deleteSemester = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'semesters', id));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `semesters/${id}`);
    }
  };

  const updateProfile = async (updates: Partial<UserProfile>) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'users', user.uid), { ...updates, updatedAt: serverTimestamp() });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const exportPDF = async () => {
    if (!appRef.current || isExporting) return;
    
    setIsExporting(true);
    const originalScrollY = window.scrollY;
    try {
      window.scrollTo(0, 0);
      // Small delay to ensure any layout changes finish
      await new Promise(resolve => setTimeout(resolve, 800));
      
      const canvas = await html2canvas(appRef.current, {
        scale: 2, 
        useCORS: true,
        logging: false,
        backgroundColor: isDarkMode ? '#09090b' : '#ffffff',
        windowWidth: 1200,
        scrollX: 0,
        scrollY: 0,
        x: 0,
        y: 0,
        onclone: (clonedDoc) => {
          const noPrintEls = clonedDoc.querySelectorAll('.no-print');
          noPrintEls.forEach(el => (el as HTMLElement).style.display = 'none');
          
          const main = clonedDoc.querySelector('main');
          if (main) {
            main.style.padding = '40px';
            main.style.width = '1200px';
          }
        }
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      
      const imgProps = pdf.getImageProperties(imgData);
      const ratio = imgProps.height / imgProps.width;
      const finalHeight = pdfWidth * ratio;

      let heightLeft = finalHeight;
      let position = 0;

      pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, finalHeight, undefined, 'FAST');
      heightLeft -= pdfHeight;

      while (heightLeft >= 0) {
        position = heightLeft - finalHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, finalHeight, undefined, 'FAST');
        heightLeft -= pdfHeight;
      }

      pdf.save(`Gradly_Report_${userProfile?.name || 'Student'}_${new Date().toLocaleDateString().replace(/\//g, '-')}.pdf`);
    } catch (e) {
      console.error('PDF Export Error:', e);
      alert('PDF generation failed. Using print fallback.');
      window.print();
    } finally {
      window.scrollTo(0, originalScrollY);
      setIsExporting(false);
    }
  };

  const exportExcel = async () => {
    try {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Academic Report');

      // Professional Color Palette (Vibrant but Clean)
      const colors = {
        title: 'FF3B82F6',      // Blue 500
        subHeader: 'FFF1F5F9',  // Slate 100
        text: 'FF1E293B',       // Slate 800
        emerald: 'FF10B981',    // Emerald 500
        indigo: 'FF6366F1',     // Indigo 500
        rose: 'FFF43F5E',       // Rose 500
        amber: 'FFF59E0B',      // Amber 500
        sky: 'FF0EA5E9'         // Sky 500
      };

      const yearColorMap: Record<string, string> = {
        'First Year': colors.emerald,
        'Second Year': colors.sky,
        'Third Year': colors.indigo,
        'Fourth Year': colors.amber,
        'Fifth Year': colors.rose
      };

      // Header row
      worksheet.mergeCells('A1:F1');
      const titleCell = worksheet.getCell('A1');
      titleCell.value = 'GRADLY ACADEMIC PERFORMANCE REPORT';
      titleCell.font = { size: 18, bold: true, color: { argb: 'FFFFFFFF' } };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.title } };
      titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
      worksheet.getRow(1).height = 45;

      // Report Info
      worksheet.getCell('A2').value = `Student Name: ${userProfile?.name || 'Student'}`;
      worksheet.getCell('A3').value = `Report Date: ${new Date().toLocaleDateString()}`;
      worksheet.getCell('D2').value = `Overall CGPA: ${stats.cgpa}`;
      worksheet.getCell('D3').value = `Percentage: ${stats.percentage}%`;
      
      [2, 3].forEach(r => {
        const row = worksheet.getRow(r);
        row.font = { bold: true, color: { argb: colors.text } };
        row.height = 22;
      });

      worksheet.addRow([]); // Spacer

      // Dynamic Content
      let currentRow = 6;

      sortedSemesters.forEach((sem) => {
        const result = semesterResults.find(r => r.id === sem.id);
        const accentColor = yearColorMap[sem.year] || colors.indigo;

        // Semester Header Row
        const semHeaderRow = worksheet.getRow(currentRow);
        semHeaderRow.values = [`${sem.year} - ${sem.name}`.toUpperCase(), '', '', '', '', sem.included ? 'INCLUDED IN CGPA' : 'EXCLUDED FROM CGPA'];
        worksheet.mergeCells(`A${currentRow}:E${currentRow}`);
        
        const cell = worksheet.getCell(`A${currentRow}`);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: accentColor } };
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
        semHeaderRow.height = 25;

        const statusCell = worksheet.getCell(`F${currentRow}`);
        statusCell.font = { bold: true, color: { argb: sem.included ? colors.emerald : 'FF94A3B8' } };
        statusCell.alignment = { horizontal: 'right', vertical: 'middle' };

        currentRow++;

        // Sub-headers
        const subHeaderRow = worksheet.getRow(currentRow);
        subHeaderRow.values = ['Subject Name', 'Grade', 'Credits', 'Grade Points', 'GPA Weight', 'Status'];
        subHeaderRow.font = { bold: true, color: { argb: colors.text } };
        subHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.subHeader } };
        subHeaderRow.height = 20;
        currentRow++;

        // Subjects
        sem.subjects.forEach(sub => {
          const row = worksheet.getRow(currentRow);
          const credits = parseFloat(sub.credits) || 0;
          const gp = GRADE_POINTS[sub.grade] || 0;
          row.values = [
            sub.name || 'Unnamed Course',
            sub.grade,
            credits,
            gp,
            credits * gp,
            ''
          ];
          row.font = { color: { argb: colors.text } };
          currentRow++;
        });

        // Semester Totals
        const totalRow = worksheet.getRow(currentRow);
        totalRow.values = ['SEMESTER SUMMARY', '', result?.credits || 0, '', result?.points || 0, `SGPA: ${result?.gpa || '0.00'}`];
        totalRow.font = { bold: true, color: { argb: accentColor } };
        totalRow.height = 22;
        worksheet.mergeCells(`A${currentRow}:B${currentRow}`);
        currentRow++;
        worksheet.addRow([]); // Spacer
        currentRow++;
      });

      // Final Footer
      const footerRow = worksheet.getRow(currentRow);
      footerRow.values = ['FINAL CUMULATIVE STANDING', '', `Credits: ${stats.totalCredits}`, '', `Points: ${stats.totalPoints}`, `CGPA: ${stats.cgpa}`];
      footerRow.height = 35;
      worksheet.mergeCells(`A${currentRow}:B${currentRow}`);
      
      const footerRefs = [`A${currentRow}`, `B${currentRow}`, `C${currentRow}`, `D${currentRow}`, `E${currentRow}`, `F${currentRow}`];
      footerRefs.forEach(ref => {
        const c = worksheet.getCell(ref);
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors.title } };
        c.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
        c.alignment = { vertical: 'middle' };
      });

      // Column formatting
      worksheet.columns = [
        { key: 'A', width: 40 },
        { key: 'B', width: 12 },
        { key: 'C', width: 12 },
        { key: 'D', width: 15 },
        { key: 'E', width: 15 },
        { key: 'F', width: 22 },
      ];

      // Border and alignment for all data
      worksheet.eachRow((row, rowNumber) => {
        row.eachCell((cell) => {
          if (rowNumber > 4) {
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
            };
          }
        });
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      saveAs(blob, `Academic_Report_${userProfile?.name || 'Student'}_${stats.cgpa}_CGPA.xlsx`);

    } catch (e) {
      console.error('Excel Export Error:', e);
      alert('Failed to generate vibrant Excel report.');
    }
  };

  const exportCSV = () => {
    try {
      const rows = [
        ['Semester', 'Year', 'Subject Name', 'Grade', 'Credits', 'Grade Points'],
        ...sortedSemesters.flatMap(sem => 
          sem.subjects.map(sub => [
            sem.name,
            sem.year,
            sub.name || 'Unnamed',
            sub.grade,
            sub.credits,
            GRADE_POINTS[sub.grade] || 0
          ])
        )
      ];

      const csvContent = rows.map(e => e.map(cell => `"${cell}"`).join(",")).join("\n");
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `Gradly_Data_${userProfile?.name || 'Student'}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('CSV Export Error:', e);
    }
  };

  // --- Rendering ---

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-zinc-950">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
          className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full"
        />
      </div>
    );
  }

  if (!user) {
    return <LandingSection onLogin={handleLogin} />;
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-zinc-950 transition-colors duration-300 pb-20">
      {/* Navbar */}
      <nav className="sticky top-0 z-50 glass border-b border-gray-200/50 dark:border-zinc-800/50 no-print">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between font-sans">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-gradient-to-br from-blue-600 to-purple-600 rounded-xl text-white shadow-lg shadow-blue-500/20">
              <GraduationCap size={20} />
            </div>
            <h1 className="text-xl font-black tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-purple-600 dark:from-blue-400 dark:to-purple-400">
              GRADLY
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
            <button 
              onClick={exportExcel}
              className="hidden lg:flex items-center gap-2 px-4 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-xl font-bold text-sm transition-colors"
              title="Download Excel"
            >
              <FileSpreadsheet size={18} />
              <span>Excel</span>
            </button>
            <button 
              onClick={handlePrint}
              className="hidden md:flex items-center gap-2 px-4 py-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-xl font-bold text-sm transition-colors"
              title="Print Page"
            >
              <Printer size={18} />
              <span>Print</span>
            </button>
            <button 
              onClick={exportPDF}
              disabled={isExporting}
              className={cn(
                "hidden sm:flex items-center gap-2 px-4 py-2 bg-zinc-900 dark:bg-white text-white dark:text-black rounded-xl font-bold text-sm transition-all shadow-sm active:scale-95",
                isExporting && "opacity-50 cursor-not-allowed"
              )}
            >
              {isExporting ? (
                <RotateCcw size={18} className="animate-spin" />
              ) : (
                <Download size={18} />
              )}
              <span>{isExporting ? 'Generating...' : 'Export PDF'}</span>
            </button>
            <button 
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="p-2 rounded-xl border border-gray-200 dark:border-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors"
            >
              {isDarkMode ? <Sun size={18} className="text-amber-400" /> : <Moon size={18} className="text-zinc-600" />}
            </button>
            <div className="h-8 w-px bg-gray-200 dark:bg-zinc-800" />
            <div className="flex items-center gap-3">
              <img src={user.photoURL || ''} className="w-8 h-8 rounded-full border-2 border-brand-500/20" alt="avatar" />
              <button onClick={handleLogout} className="p-2 text-gray-500 hover:text-red-500 transition-colors">
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-8" ref={appRef}>
        {/* Main Dashboard Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Sidebar Tabs */}
          <aside className="lg:col-span-3 space-y-2 no-print">
            <TabButton 
              active={activeTab === 'calculator'} 
              onClick={() => setActiveTab('calculator')} 
              icon={<LayoutDashboard size={18} />} 
              label="Calculators" 
            />
            <TabButton 
              active={activeTab === 'analytics'} 
              onClick={() => setActiveTab('analytics')} 
              icon={<TrendingUp size={18} />} 
              label="Performance" 
            />
            <TabButton 
              active={activeTab === 'profile'} 
              onClick={() => setActiveTab('profile')} 
              icon={<User size={18} />} 
              label="Student Profile" 
            />
            
            <div className="pt-6">
              <div className="p-6 rounded-[2rem] bg-zinc-900 border border-zinc-800 text-white shadow-2xl shadow-zinc-500/10 overflow-hidden relative group">
                <div className="absolute inset-0 bg-gradient-to-br from-indigo-600/30 to-purple-600/30 opacity-100 group-hover:scale-110 transition-transform duration-700" />
                <p className="relative z-10 text-[10px] font-black uppercase tracking-[0.3em] text-zinc-500 mb-2">Global Standing</p>
                <div className="relative z-10 flex items-baseline gap-2">
                  <h2 className="text-6xl font-black bg-gradient-to-br from-white to-zinc-400 bg-clip-text text-transparent italic tracking-tighter">
                    {stats.cgpa}
                  </h2>
                  <span className="text-sm font-black text-zinc-600">GPA</span>
                </div>
                <div className="relative z-10 mt-6 flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black text-zinc-500 uppercase">Weightage</span>
                    <span className="text-sm font-black text-emerald-400">{stats.percentage}%</span>
                  </div>
                  <div className="h-8 w-px bg-zinc-800" />
                  <div className="flex flex-col items-end">
                    <span className="text-[10px] font-black text-zinc-500 uppercase">Records</span>
                    <span className="text-sm font-black text-indigo-400">{stats.semCount} Sem</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 shadow-sm space-y-4">
              <div>
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest flex items-center gap-1 mb-2">
                  <Calculator size={14} /> Formula Guide
                </h3>
                <div className="space-y-2 text-[10px] font-medium text-gray-500 dark:text-zinc-400 italic">
                  <p><span className="font-bold text-brand-600">SGPA:</span> Σ(Credits × Points) / Σ(Credits)</p>
                  <p><span className="font-bold text-brand-600">CGPA:</span> Σ(Sem Credits × SGPA) / Σ(Total Credits)</p>
                </div>
              </div>

              {userProfile && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest flex items-center gap-1">
                      <Target size={14} /> GPA Target
                    </h3>
                    <span className={cn(
                      "text-[10px] font-bold px-2 py-0.5 rounded-full",
                      stats.targetDiff <= 0 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                    )}>
                      {stats.targetDiff <= 0 ? 'Exceeded!' : `${stats.targetDiff} to target`}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-gray-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, (stats.cgpa / userProfile.targetGPA) * 100)}%` }}
                      className="h-full bg-gradient-to-r from-blue-500 to-purple-500"
                    />
                  </div>
                  <div className="flex justify-between mt-2 text-[9px] font-bold text-gray-400">
                    <span>Current: {stats.cgpa}</span>
                    <span>Target: {userProfile.targetGPA}</span>
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* Content Area */}
          <div className="lg:col-span-9">
            <AnimatePresence mode="wait">
              {activeTab === 'calculator' && (
                <motion.div 
                  key="calc"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-6"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-2xl font-bold tracking-tight">SGPA & CGPA Calculators</h2>
                      <p className="text-gray-500 dark:text-zinc-500">Add subjects or combine semester results.</p>
                    </div>
                    <button 
                      onClick={addSemester}
                      className="px-5 py-2.5 bg-zinc-900 dark:bg-white text-white dark:text-black rounded-xl font-bold text-sm shadow-xl hover:scale-105 active:scale-95 transition-all flex items-center gap-2"
                    >
                      <Plus size={18} />
                      New Semester
                    </button>
                  </div>

                  {semesters.length === 0 ? (
                    <div className="py-20 flex flex-col items-center justify-center text-center space-y-4 border-2 border-dashed border-gray-200 dark:border-zinc-800 rounded-3xl">
                      <div className="p-4 bg-gray-100 dark:bg-zinc-900 rounded-full text-gray-400">
                        <History size={40} />
                      </div>
                      <div>
                        <h4 className="text-lg font-bold">No Data Yet</h4>
                        <p className="text-sm text-gray-500 max-w-xs">Start by adding your first semester details to calculate your SGPA.</p>
                      </div>
                      <button onClick={addSemester} className="text-brand-500 font-bold flex items-center gap-2">
                        Get Started <ArrowRight size={16} />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {sortedSemesters.map((sem, idx) => (
                        <SemesterCard 
                          key={sem.id} 
                          semester={sem} 
                          onUpdate={(u: any) => updateSemester(sem.id, u)}
                          onDelete={() => deleteSemester(sem.id)}
                          isDark={isDarkMode}
                          autoExpand={newlyAddedId === sem.id}
                        />
                      ))}
                    </div>
                  )}
                </motion.div>
              )}

              {activeTab === 'analytics' && (
                <motion.div 
                  key="analytics"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-8"
                >
                  {/* Vibrant Analytics Header */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                    <div className="p-8 rounded-[2.5rem] bg-zinc-900 border border-zinc-800 text-white shadow-2xl relative overflow-hidden group">
                      <div className="absolute inset-0 bg-gradient-to-br from-blue-600/30 via-indigo-600/20 to-transparent" />
                      <p className="relative z-10 text-[10px] font-black uppercase tracking-[0.3em] text-zinc-500 mb-2">Live Standing</p>
                      <h3 className="relative z-10 text-5xl font-black italic tracking-tighter">{stats.cgpa}</h3>
                      <div className="relative z-10 mt-4 text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                        <TrendingUp size={12} /> {stats.percentage}% Cumulative
                      </div>
                    </div>
                    
                    <div className="p-8 rounded-[2.5rem] bg-indigo-600 text-white shadow-2xl shadow-indigo-500/20 relative overflow-hidden group">
                      <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent" />
                      <p className="relative z-10 text-[10px] font-black uppercase tracking-[0.3em] text-indigo-300 mb-2">Total Power</p>
                      <h3 className="relative z-10 text-5xl font-black italic tracking-tighter">
                        {semesterResults.reduce((acc, r) => acc + (semesters.find(s => s.id === r.id)?.included ? r.points : 0), 0).toFixed(0)}
                      </h3>
                      <div className="relative z-10 mt-4 text-[10px] font-bold text-indigo-200 flex items-center gap-1">
                        <Star size={12} /> Earned Points
                      </div>
                    </div>

                    <div className="p-8 rounded-[2.5rem] bg-rose-600 text-white shadow-2xl shadow-rose-500/20 relative overflow-hidden group">
                      <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent" />
                      <p className="relative z-10 text-[10px] font-black uppercase tracking-[0.3em] text-rose-300 mb-2">Academic Mass</p>
                      <h3 className="relative z-10 text-5xl font-black italic tracking-tighter">
                        {semesterResults.reduce((acc, r) => acc + (semesters.find(s => s.id === r.id)?.included ? r.credits : 0), 0)}
                      </h3>
                      <div className="relative z-10 mt-4 text-[10px] font-bold text-rose-200 flex items-center gap-1">
                        <ShieldCheck size={12} /> Total Credits
                      </div>
                    </div>
                  </div>

                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <AnalyticsCard title="GPA Trend" isDark={isDarkMode}>
                      <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={semesterResults}>
                            <defs>
                              <linearGradient id="colorGpa" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4}/>
                                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDarkMode ? '#27272a' : '#f1f5f9'} />
                            <XAxis 
                              dataKey="name" 
                              axisLine={false} 
                              tickLine={false} 
                              tick={{ fill: isDarkMode ? '#71717a' : '#94a3b8', fontSize: 10 }}
                            />
                            <YAxis 
                              domain={[0, 10]} 
                              axisLine={false} 
                              tickLine={false} 
                              tick={{ fill: isDarkMode ? '#71717a' : '#94a3b8', fontSize: 10 }}
                            />
                            <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 30px -5px rgba(0,0,0,0.1)', backgroundColor: isDarkMode ? '#18181b' : '#fff' }} />
                            <Area type="monotone" dataKey="gpa" stroke="#3b82f6" strokeWidth={4} fill="url(#colorGpa)" />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </AnalyticsCard>

                    <AnalyticsCard title="Credits per Semester" isDark={isDarkMode}>
                      <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={semesterResults}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDarkMode ? '#27272a' : '#f1f5f9'} />
                            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 10 }} />
                            <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 10 }} />
                            <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', backgroundColor: isDarkMode ? '#18181b' : '#fff' }} />
                            <Bar 
                              dataKey={(s) => s.subjects.reduce((a: any, b: any) => a + (parseFloat(b.credits) || 0), 0)} 
                              name="Credits"
                              fill="#7c3aed" 
                              radius={[6, 6, 0, 0]} 
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </AnalyticsCard>
                  </div>

                  <div className="bg-white dark:bg-zinc-900 rounded-3xl p-8 border border-gray-200 dark:border-zinc-800 shadow-sm">
                    <h3 className="text-xl font-bold mb-6">Subject Grade Distribution</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-4">
                      {Object.keys(GRADE_POINTS).map((grade, idx) => {
                        const count = semesters.reduce((acc, sem) => 
                          acc + sem.subjects.filter(s => s.grade === grade).length, 0
                        );
                        // Vibrant color mapping
                        const colors: { [key: string]: string } = {
                          'O': 'bg-emerald-500 text-white',
                          'A+': 'bg-indigo-600 text-white',
                          'A': 'bg-blue-600 text-white',
                          'B+': 'bg-purple-600 text-white',
                          'B': 'bg-amber-500 text-white',
                          'C': 'bg-rose-500 text-white',
                          'RA': 'bg-zinc-900 text-white'
                        };
                        return (
                          <div key={grade} className={cn(
                            "p-5 rounded-3xl text-center shadow-lg transition-transform hover:scale-105",
                            count > 0 ? colors[grade] : "bg-gray-100 dark:bg-zinc-800 text-gray-400 opacity-40"
                          )}>
                            <span className="text-3xl font-black">{grade}</span>
                            <p className={cn(
                              "text-[10px] font-black uppercase tracking-tighter mt-1 opacity-70",
                            )}>
                              {count} Subjects
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === 'profile' && userProfile && (
                <motion.div 
                  key="profile"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="max-w-2xl space-y-6"
                >
                  <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-gray-200 dark:border-zinc-800 p-8 shadow-sm">
                    <div className="flex items-center gap-6 mb-8">
                       <div className="relative">
                          <img src={userProfile.photoURL} className="w-24 h-24 rounded-full border-4 border-brand-500/10 shadow-xl" alt="profile" />
                          <div className="absolute bottom-1 right-1 p-1.5 bg-emerald-500 rounded-full border-4 border-white dark:border-zinc-900">
                             <ShieldCheck size={14} className="text-white" />
                          </div>
                       </div>
                       <div>
                          <h2 className="text-2xl font-black">{userProfile.name}</h2>
                          <p className="text-gray-500 font-medium">{userProfile.email}</p>
                          <div className="flex gap-2 mt-2">
                             <span className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 text-[10px] font-black uppercase tracking-wider">Scholar</span>
                             <span className="px-2 py-0.5 rounded-lg bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 text-[10px] font-black uppercase tracking-wider">Active</span>
                          </div>
                       </div>
                    </div>

                    <div className="space-y-6">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <ProfileInput 
                          label="Preferred Name" 
                          value={userProfile.name} 
                          onChange={(v: string) => updateProfile({ name: v })}
                        />
                        <ProfileInput 
                          label="Target CGPA" 
                          type="number"
                          step="0.1"
                          min="0"
                          max="10"
                          value={userProfile.targetGPA.toString()} 
                          onChange={(v: string) => updateProfile({ targetGPA: parseFloat(v) || 0 })}
                        />
                      </div>

                      <div className="p-6 rounded-2xl bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-900/30">
                        <h4 className="text-sm font-bold text-amber-700 dark:text-amber-400 flex items-center gap-2 mb-2">
                          <Info size={16} /> GPA Goal Predictor
                        </h4>
                        <p className="text-xs text-amber-600 dark:text-amber-500 leading-relaxed">
                          To reach your target of <span className="font-bold underline">{userProfile.targetGPA}</span> from your current <span className="font-bold">{stats.cgpa}</span>, 
                          you need to maintain an average GPA of <span className="font-bold underline">{Math.max(0, (userProfile.targetGPA * 8 - stats.cgpa * stats.semCount) / (8 - stats.semCount || 1)).toFixed(2)}</span> in your remaining semesters (assuming 8 semesters total).
                        </p>
                      </div>

                      <div className="space-y-4 pt-4 border-t border-gray-100 dark:border-zinc-800">
                        <h4 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em]">Export Data & Reports</h4>
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <button 
                            onClick={exportPDF} 
                            disabled={isExporting}
                            className={cn(
                              "px-6 py-4 bg-zinc-900 dark:bg-white text-white dark:text-black rounded-2xl font-black flex items-center justify-center gap-3 shadow-xl shadow-zinc-500/10 hover:scale-[1.02] active:scale-95 transition-all text-sm",
                              isExporting && "opacity-70 cursor-not-allowed"
                            )}
                          >
                            {isExporting ? <RotateCcw size={18} className="animate-spin" /> : <Download size={18} />}
                            {isExporting ? 'Generating PDF...' : 'Download PDF'}
                          </button>

                          <button 
                            onClick={exportExcel} 
                            className="px-6 py-4 bg-emerald-500 text-white rounded-2xl font-black hover:scale-[1.02] active:scale-95 transition-all flex items-center justify-center gap-3 shadow-xl shadow-emerald-500/10 text-sm"
                          >
                            <FileSpreadsheet size={18} /> Download Excel
                          </button>

                          <button 
                            onClick={handlePrint} 
                            className="px-6 py-4 bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 rounded-2xl font-black hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors flex items-center justify-center gap-3 text-sm"
                          >
                            <Printer size={18} /> Print Report
                          </button>

                          <button 
                            onClick={exportCSV} 
                            className="px-6 py-4 bg-zinc-100 dark:bg-zinc-800 text-gray-500 dark:text-zinc-400 rounded-2xl font-black hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors flex items-center justify-center gap-3 text-sm"
                          >
                            <Download size={18} /> Export CSV
                          </button>
                        </div>

                        <button 
                          onClick={handleLogout} 
                          className="w-full px-6 py-4 border-2 border-red-100 dark:border-red-900/20 text-red-500 rounded-2xl font-black hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors text-sm flex items-center justify-center gap-2"
                        >
                          <LogOut size={18} /> Logout Account
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>

      <footer className="mt-20 max-w-7xl mx-auto px-4 py-12 border-t border-gray-200 dark:border-zinc-800 text-center">
        <div className="flex items-center justify-center gap-2 mb-4">
           <div className="w-8 h-8 bg-gray-200 dark:bg-zinc-800 rounded-lg flex items-center justify-center">
              <GraduationCap size={16} className="text-gray-400" />
           </div>
           <span className="font-black text-gray-300 dark:text-zinc-700">GRADLY</span>
        </div>
        <p className="text-sm text-gray-500 ">
          &copy; {new Date().getFullYear()} Gradly HQ. Proudly helping students stay on track.
        </p>
      </footer>

      {/* Floating Action Button for Mobile */}
      <div className="sm:hidden fixed bottom-6 right-6 z-50 flex flex-col gap-3 no-print">
        <button 
          onClick={handlePrint}
          className="w-12 h-12 bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-full flex items-center justify-center shadow-xl active:scale-90 transition-transform border border-gray-200 dark:border-zinc-700"
          title="Print"
        >
          <Printer size={20} />
        </button>
        <button 
          onClick={exportExcel}
          className="w-12 h-12 bg-emerald-500 text-white rounded-full flex items-center justify-center shadow-xl active:scale-90 transition-transform"
          title="Download Excel"
        >
          <FileSpreadsheet size={20} />
        </button>
        <button 
          onClick={exportPDF}
          disabled={isExporting}
          className={cn(
            "w-14 h-14 bg-brand-600 text-white rounded-full flex items-center justify-center shadow-2xl shadow-brand-500/40 active:scale-90 transition-transform",
            isExporting && "opacity-50"
          )}
          title="Download Report"
        >
          {isExporting ? (
            <RotateCcw size={24} className="animate-spin" />
          ) : (
            <Download size={24} />
          )}
        </button>
      </div>
      <Analytics />
    </div>
  );
}

// --- Internal Support Components ---

function LandingSection({ onLogin }: { onLogin: () => void }) {
  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 flex flex-col items-center justify-center relative overflow-hidden p-6">
      {/* Background blobs */}
      <div className="absolute top-1/4 -left-20 w-[500px] h-[500px] bg-blue-500/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-1/4 -right-20 w-[500px] h-[500px] bg-purple-500/10 rounded-full blur-[120px] pointer-events-none" />

      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-2xl text-center space-y-8 relative z-10"
      >
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-900/30 text-blue-600 dark:text-blue-400 text-xs font-bold uppercase tracking-widest">
          Introducing Gradly 2.0
        </div>
        <h1 className="text-6xl sm:text-8xl font-black tracking-tight leading-[0.95]">
          Master Your <br/>
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-purple-600">Grades.</span>
        </h1>
        <p className="text-lg text-gray-500 dark:text-zinc-500 max-w-lg mx-auto font-medium">
          A smart, private workspace for students to track SGPA, overall CGPA, and visualize academic performance with ease.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
          <button 
            onClick={onLogin}
            className="w-full sm:w-auto px-8 py-5 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-3xl font-black text-lg shadow-2xl shadow-blue-500/40 hover:scale-105 active:scale-95 transition-all flex items-center justify-center gap-3"
          >
            Get Started with Google <ArrowRight size={22} />
          </button>
        </div>

        <div className="pt-12 grid grid-cols-2 sm:grid-cols-4 gap-4 max-w-xl mx-auto opacity-50">
           <LandingFeat icon={<Calculator size={16}/>} label="Fast CGPA" />
           <LandingFeat icon={<TrendingUp size={16}/>} label="Analytics" />
           <LandingFeat icon={<ShieldCheck size={16}/>} label="Secure Cloud" />
           <LandingFeat icon={<Download size={16}/>} label="PDF Reports" />
        </div>
      </motion.div>
    </div>
  );
}

function LandingFeat({ icon, label }: any) {
  return (
    <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest">
       <span className="p-1 bg-gray-100 dark:bg-zinc-800 rounded">{icon}</span>
       {label}
    </div>
  );
}

function TabButton({ active, onClick, icon, label }: any) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "w-full px-5 py-4 rounded-2xl flex items-center gap-3 font-bold transition-all group relative overflow-hidden",
        active 
          ? "bg-white dark:bg-zinc-900 text-brand-600 dark:text-brand-400 shadow-sm border border-gray-200/50 dark:border-zinc-800/50" 
          : "text-gray-500 hover:bg-gray-100 dark:hover:bg-zinc-900/50"
      )}
    >
      <span className={cn(active ? "text-brand-500" : "text-gray-400 group-hover:text-gray-600")}>
        {icon}
      </span>
      {label}
      {active && <motion.div layoutId="tab-pill" className="absolute left-0 w-1 h-6 bg-brand-500 rounded-r-full" />}
    </button>
  );
}

function SemesterCard({ semester, onUpdate, onDelete, isDark, autoExpand }: any) {
  const [expanded, setExpanded] = useState(autoExpand || false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (autoExpand) {
      setExpanded(true);
    }
  }, [autoExpand]);
  
  const sgpa = useMemo(() => {
    let totalPoints = 0;
    let totalCredits = 0;
    semester.subjects.forEach((sub: any) => {
      const c = parseFloat(sub.credits) || 0;
      totalPoints += c * (GRADE_POINTS[sub.grade] || 0);
      totalCredits += c;
    });
    return totalCredits > 0 ? parseFloat((totalPoints / totalCredits).toFixed(2)) : 0;
  }, [semester.subjects]);

  const calculateGPALocally = (subs: any[]) => {
    let totalPoints = 0;
    let totalCredits = 0;
    subs.forEach((sub: any) => {
      const c = parseFloat(sub.credits) || 0;
      totalPoints += c * (GRADE_POINTS[sub.grade] || 0);
      totalCredits += c;
    });
    return totalCredits > 0 ? parseFloat((totalPoints / totalCredits).toFixed(2)) : 0;
  };

  const addSubject = () => {
    const newSubjects = [...semester.subjects, { 
      id: `s${semester.subjects.length}-${Math.random().toString(36).substr(2, 5)}`, 
      name: '', 
      grade: 'O', 
      credits: '4' 
    }];
    const newGpa = calculateGPALocally(newSubjects);
    onUpdate({ subjects: newSubjects, gpa: newGpa });
  };

  const removeSubject = (idx: number) => {
    if (semester.subjects.length === 1) return;
    const newSubjects = [...semester.subjects];
    newSubjects.splice(idx, 1);
    const newGpa = calculateGPALocally(newSubjects);
    onUpdate({ subjects: newSubjects, gpa: newGpa });
  };

  const updateSub = (idx: number, field: string, val: string) => {
    const newSubjects = [...semester.subjects];
    newSubjects[idx] = { ...newSubjects[idx], [field]: val };
    const newGpa = calculateGPALocally(newSubjects);
    onUpdate({ subjects: newSubjects, gpa: newGpa });
  };

  return (
    <motion.div 
      layout
      className={cn(
        "bg-white dark:bg-zinc-900 rounded-3xl border transition-all duration-300 relative overflow-hidden",
        semester.included ? "border-gray-200 dark:border-zinc-800 shadow-sm" : "border-gray-200 border-dashed opacity-70"
      )}
    >
      {/* Dynamic Background Accent */}
      <div className={cn(
        "absolute top-0 left-0 w-1 h-full rounded-l-3xl",
        semester.year === 'First Year' && "bg-emerald-500",
        semester.year === 'Second Year' && "bg-blue-500",
        semester.year === 'Third Year' && "bg-purple-500",
        semester.year === 'Fourth Year' && "bg-orange-500",
        semester.year === 'Fifth Year' && "bg-rose-500"
      )} />

      <div 
        className="p-5 flex items-center justify-between cursor-pointer group relative z-10"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-4">
           <div className={cn(
             "p-3 rounded-2xl transition-colors",
             semester.year === 'First Year' ? "bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600" :
             semester.year === 'Second Year' ? "bg-blue-50 dark:bg-blue-900/20 text-blue-600" :
             semester.year === 'Third Year' ? "bg-purple-50 dark:bg-purple-900/20 text-purple-600" :
             semester.year === 'Fourth Year' ? "bg-orange-50 dark:bg-orange-900/20 text-orange-600" :
             "bg-rose-50 dark:bg-rose-900/20 text-rose-600"
           )}>
             <BookOpen size={20} />
           </div>
           <div>
              <div className="flex items-center gap-1.5 mb-1">
                 <select 
                    className={cn(
                      "text-[10px] uppercase font-black px-2 py-0.5 rounded-lg border-none focus:ring-0 cursor-pointer transition-colors",
                      semester.year === 'First Year' ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40" :
                      semester.year === 'Second Year' ? "bg-blue-50 text-blue-700 dark:bg-blue-900/40" :
                      semester.year === 'Third Year' ? "bg-purple-50 text-purple-700 dark:bg-purple-900/40" :
                      semester.year === 'Fourth Year' ? "bg-orange-50 text-orange-700 dark:bg-orange-900/40" :
                      "bg-rose-50 text-rose-700 dark:bg-rose-900/40"
                    )}
                    value={semester.year}
                    onChange={(e) => { e.stopPropagation(); onUpdate({ year: e.target.value }); }}
                    onClick={(e) => e.stopPropagation()}
                 >
                    <option value="First Year">First Year</option>
                    <option value="Second Year">Second Year</option>
                    <option value="Third Year">Third Year</option>
                    <option value="Fourth Year">Fourth Year</option>
                    <option value="Fifth Year">Fifth Year</option>
                 </select>
                 <select 
                    className="text-lg font-black bg-transparent border-none p-0 focus:ring-0 text-zinc-900 dark:text-white cursor-pointer hover:text-brand-600 transition-colors"
                    value={semester.name}
                    onChange={(e) => { e.stopPropagation(); onUpdate({ name: e.target.value }); }}
                    onClick={(e) => e.stopPropagation()}
                 >
                    <option value="I-Sem">I-Sem</option>
                    <option value="II-Sem">II-Sem</option>
                    <option value="III-Sem">III-Sem</option>
                 </select>
              </div>
              <p className="text-xs font-bold text-gray-400 flex items-center gap-3">
                 <span>{semester.subjects.length} Subjects</span>
                 <span>{semester.subjects.reduce((a:any, b:any) => a + (parseFloat(b.credits) || 0), 0)} Credits</span>
              </p>
           </div>
        </div>

        <div className="flex items-center gap-4 sm:gap-10">
           <div className="flex flex-col items-end gap-1" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase text-gray-400 hidden sm:block">Include in CGPA</span>
                <button 
                  onClick={() => onUpdate({ included: !semester.included })}
                  className={cn("w-9 h-5 rounded-full relative transition-all duration-200", semester.included ? "bg-brand-500" : "bg-gray-200 dark:bg-zinc-800")}
                >
                  <div className={cn("absolute top-1 w-3 h-3 rounded-full bg-white shadow-sm transition-all", semester.included ? "left-5" : "left-1")} />
                </button>
              </div>
              <span className={cn(
                "text-[8px] font-black uppercase px-1.5 py-0.5 rounded",
                semester.included ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" : "bg-gray-100 text-gray-500 dark:bg-zinc-800 dark:text-zinc-500"
              )}>
                {semester.included ? 'Contributing' : 'Excluded'}
              </span>
           </div>

           <div className="text-right">
              <p className="text-[10px] uppercase font-black text-gray-400">SGPA</p>
              <h4 className="text-2xl font-black text-brand-600 dark:text-brand-400">{sgpa}</h4>
           </div>

           <div className="flex items-center gap-1">
              {isDeleting ? (
                <div className="flex items-center gap-1 bg-red-50 dark:bg-red-900/20 p-1 rounded-lg border border-red-100 dark:border-red-900/30">
                  <button 
                    onClick={(e) => { e.stopPropagation(); onDelete(); }}
                    className="px-2 py-1 bg-red-500 text-white text-[10px] font-bold rounded-md hover:bg-red-600 transition-colors"
                  >
                    Confirm
                  </button>
                  <button 
                    onClick={(e) => { e.stopPropagation(); setIsDeleting(false); }}
                    className="px-2 py-1 text-[10px] font-bold text-gray-500 hover:text-gray-700 dark:text-zinc-400 dark:hover:text-zinc-200"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button 
                  onClick={(e) => { e.stopPropagation(); setIsDeleting(true); }} 
                  className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                  title="Delete Semester"
                >
                  <Trash2 size={16} />
                </button>
              )}
              <button 
                onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
                className="p-2"
              >
                {expanded ? <ChevronUp size={20} className="text-gray-300" /> : <ChevronDown size={20} className="text-gray-300" />}
              </button>
           </div>
        </div>
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="border-t border-gray-100 dark:border-zinc-800 p-6 space-y-4"
          >
            <div className="hidden sm:grid grid-cols-12 gap-4 text-[10px] font-black text-gray-400 uppercase tracking-widest px-4">
              <div className="col-span-6">Subject</div>
              <div className="col-span-3 text-center">Grade</div>
              <div className="col-span-2 text-center">Credits</div>
            </div>

            <div className="space-y-2">
              {semester.subjects.map((sub: any, sIdx: number) => (
                <div key={sub.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center group/row">
                  <div className="col-span-6">
                    <input 
                      className="w-full px-4 py-2.5 bg-gray-50 dark:bg-zinc-800/50 border-none rounded-xl text-sm font-bold focus:ring-2 focus:ring-brand-500/10 outline-none"
                      placeholder="e.g. Applied Physics"
                      value={sub.name}
                      onChange={(e) => updateSub(sIdx, 'name', e.target.value)}
                    />
                  </div>
                  <div className="col-span-3">
                    <select 
                      className="w-full px-4 py-2.5 bg-gray-50 dark:bg-zinc-800/50 border-none rounded-xl text-sm font-bold focus:ring-2 focus:ring-brand-500/10 outline-none appearance-none"
                      value={sub.grade}
                      onChange={(e) => updateSub(sIdx, 'grade', e.target.value)}
                    >
                      {Object.keys(GRADE_POINTS).map(g => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <input 
                      type="number"
                      className="w-full px-4 py-2.5 bg-gray-50 dark:bg-zinc-800/50 border-none rounded-xl text-sm font-bold focus:ring-2 focus:ring-brand-500/10 outline-none text-center"
                      value={sub.credits}
                      onChange={(e) => updateSub(sIdx, 'credits', e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          addSubject();
                        }
                      }}
                    />
                  </div>
                  <div className="col-span-1 flex justify-end">
                    <button 
                      onClick={() => removeSubject(sIdx)}
                      className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                      title="Remove Course"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button 
              onClick={addSubject}
              className="w-full py-3 border-2 border-dashed border-gray-100 dark:border-zinc-800 rounded-2xl text-gray-400 hover:text-brand-500 hover:border-brand-500 hover:bg-brand-50/10 transition-all text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2"
            >
              <Plus size={16} /> Add Course
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function AnalyticsCard({ title, children, isDark }: any) {
  return (
    <div className="bg-white dark:bg-zinc-900 p-8 rounded-3xl border border-gray-200 dark:border-zinc-800 shadow-sm">
      <h3 className="text-xl font-bold mb-8 flex items-center gap-2">
        <span className="w-1.5 h-6 bg-brand-500 rounded-full" />
        {title}
      </h3>
      {children}
    </div>
  );
}

function ProfileInput({ label, onChange, ...props }: any) {
  return (
    <div className="space-y-1.5">
      <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1">{label}</p>
      <input 
        className="w-full px-5 py-3.5 bg-gray-50 dark:bg-zinc-800/50 border border-gray-100 dark:border-zinc-800 rounded-2xl text-sm font-bold focus:ring-2 focus:ring-brand-500/10 outline-none"
        onChange={(e) => onChange(e.target.value)}
        {...props}
      />
    </div>
  );
}
