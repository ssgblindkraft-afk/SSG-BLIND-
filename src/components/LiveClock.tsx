import { useEffect, useState } from 'react';

function formatNow(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function LiveClock({ className = '' }: { className?: string }) {
  const [timeText, setTimeText] = useState<string>(() => formatNow());

  useEffect(() => {
    const id = window.setInterval(() => {
      setTimeText(formatNow());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return <span className={className}>{timeText}</span>;
}
