import { useEffect, useRef } from 'react';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { io } from 'socket.io-client';
import 'xterm/css/xterm.css';

export default function TerminalPane({ sessionId, onSessionCreated, onStatusUpdate, isVisible }) {
  const containerRef = useRef(null);
  const termRef = useRef(null);
  const fitAddonRef = useRef(null);
  const socketRef = useRef(null);
  const sessionIdRef = useRef(sessionId);

  useEffect(() => {
    const token = localStorage.getItem('cloudshell_token');
    const term = new Terminal({
      theme: { background: '#030712', foreground: '#d1fae5', cursor: '#4ade80' },
      fontFamily: 'monospace',
      fontSize: 14,
      cursorBlink: true,
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    termRef.current = term;
    fitAddonRef.current = fitAddon;

    const socket = io({ auth: { token } });
    socketRef.current = socket;

    socket.on('connect', () => {
      term.writeln('\r\n\x1b[32mConnecting...\x1b[0m');
      socket.emit('join-session', { sessionId: sessionIdRef.current });
    });

    socket.on('session-ready', ({ sessionId: newId }) => {
      sessionIdRef.current = newId;
      onSessionCreated?.(newId);
      term.write('\x1b[2K\r\x1b[32mConnected.\x1b[0m\r\n');
    });

    socket.on('output', (data) => term.write(data));

    socket.on('session-status', (data) => {
      onStatusUpdate?.(data);
    });

    socket.on('connect_error', () => {
      term.writeln('\r\n\x1b[31mAuthentication failed. Please refresh.\x1b[0m');
      onStatusUpdate?.({ sessionId: sessionIdRef.current, status: 'disconnected', cwd: '', lastLine: '', lastActive: Date.now() });
    });

    term.onData((data) => socket.emit('input', data));

    const handleResize = () => {
      fitAddon.fit();
      socket.emit('resize', { cols: term.cols, rows: term.rows });
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      socket.disconnect();
      term.dispose();
    };
  }, []);

  useEffect(() => {
    if (isVisible && fitAddonRef.current && termRef.current) {
      setTimeout(() => {
        fitAddonRef.current.fit();
        socketRef.current?.emit('resize', {
          cols: termRef.current.cols,
          rows: termRef.current.rows,
        });
      }, 50);
    }
  }, [isVisible]);

  return (
    <div ref={containerRef} className="w-full h-full" />
  );
}
