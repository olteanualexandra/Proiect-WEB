// SQLite are un singur scriitor. Cand mai multe cereri de scriere (cu tranzactii pe conexiuni
// separate) ruleaza in paralel, ele se blocheaza reciproc: Sequelize reincearca cu pauze, iar
// la ~10 scrieri simultane cererile depasesc zeci de secunde sau cedeaza (observat in teste).
// Setarea `busy_timeout` nu ajuta: sqlite3 asteapta in firele din threadpool-ul libuv si le poate
// epuiza, deci chiar si COMMIT-ul care ar debloca restul nu mai are un fir liber.
//
// Solutia: cererile care modifica date trec una cate una printr-o coada in proces.
// Citirile (GET) nu intra in coada; cu `journal_mode=WAL` ele nu blocheaza scrierile.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function createWriteQueue() {
  let tail = Promise.resolve();

  return function writeQueue(req, res, next) {
    if (SAFE_METHODS.has(req.method)) return next();

    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const previous = tail;
    tail = previous.then(() => gate);

    let released = false;
    let abandoned = false;
    const done = () => {
      if (!released) {
        released = true;
        release();
      }
    };
    // Locul in coada se elibereaza cand raspunsul s-a terminat sau cand clientul a renuntat.
    res.once('finish', done);
    res.once('close', () => {
      abandoned = !res.writableFinished;
      done();
    });

    previous.then(() => {
      // Clientul a plecat cat asteptam la coada: nu mai executam cererea.
      // (Nu folosim req.destroyed: Node il marcheaza true dupa ce corpul a fost citit.)
      if (abandoned) return undefined;
      return next();
    });
    return undefined;
  };
}

module.exports = { createWriteQueue };
