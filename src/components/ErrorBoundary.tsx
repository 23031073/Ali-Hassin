import React from 'react';
import { RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'حدث خطأ غير متوقع.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application error:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      let friendly = 'تعذّر إتمام العملية بسبب خطأ في النظام أو الصلاحيات.';
      if (this.state.message.includes('Quota exceeded')) {
        friendly = 'تم تجاوز الحد اليومي لقاعدة البيانات. يُعاد الضبط غداً.';
      } else if (this.state.message.includes('Missing or insufficient permissions')) {
        friendly = 'ليست لديك صلاحية للوصول إلى هذه البيانات.';
      }

      return (
        <div className="min-h-screen bg-white flex items-center justify-center p-6" dir="rtl">
          <div className="w-full max-w-md border border-[#e7e8ee] rounded-2xl p-8 text-center bg-white">
            <h1 className="text-xl font-bold text-[#14142b] mb-2">زمن للطلبات</h1>
            <p className="text-sm text-[#66687a] mb-6 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#d40000] text-white font-semibold text-sm hover:bg-[#b30000] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
