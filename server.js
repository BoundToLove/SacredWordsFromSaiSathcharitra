const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));
app.use('/data', express.static(path.join(__dirname, 'data')));

app.get('/api/quotes', (req, res) => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'quotes.json'), 'utf8'));
  res.json(data);
});

app.get('/api/chapter/:chapter', (req, res) => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'chapters.json'), 'utf8'));
  const text = data[req.params.chapter];
  if (text) {
    res.json({ chapter: parseInt(req.params.chapter), text });
  } else {
    res.status(404).json({ error: 'Chapter not found' });
  }
});

app.get('/api/quotes/:chapter', (req, res) => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'quotes.json'), 'utf8'));
  const chapter = data.find(ch => ch.chapter === parseInt(req.params.chapter));
  if (chapter) {
    res.json(chapter);
  } else {
    res.status(404).json({ error: 'Chapter not found' });
  }
});

app.listen(PORT, () => {
  console.log(`Sai Satcharitra app running at http://localhost:${PORT}`);
});
