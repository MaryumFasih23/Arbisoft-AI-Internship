import { createServer } from 'node:http';
import { simpleParser } from 'mailparser';
import { SMTPServer } from 'smtp-server';

// Receives the emails of the local API and lists them at http://localhost:8025.
const SMTP_PORT = Number(process.env.MAIL_SMTP_PORT ?? 1025);
const HTTP_PORT = Number(process.env.MAIL_HTTP_PORT ?? 8025);
const MAX_MESSAGES = 100;

interface Message {
  to: string;
  subject: string;
  text: string;
}
const messages: Message[] = [];

const smtp = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  onData(stream, session, callback) {
    simpleParser(stream)
      .then(({ subject = '', text = '' }) => {
        const to = session.envelope.rcptTo.map(({ address }) => address).join(', ');
        messages.unshift({ to, subject, text });
        messages.length = Math.min(messages.length, MAX_MESSAGES);
        callback();
      })
      .catch(callback);
  },
});

const http = createServer((req, res) => {
  if (req.url === '/messages') {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(messages));
    return;
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(
    messages
      .map(({ to, subject, text }) => `To: ${to}\nSubject: ${subject}\n\n${text}`)
      .join('\n\n\n') || 'No emails yet.',
  );
});

smtp.listen(SMTP_PORT, '127.0.0.1');
http.listen(HTTP_PORT, '127.0.0.1', () => {
  console.log(
    `Mail catcher: smtp://localhost:${SMTP_PORT}, inbox at http://localhost:${HTTP_PORT}`,
  );
});
