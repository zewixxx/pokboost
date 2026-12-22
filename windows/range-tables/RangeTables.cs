// Range-tables : range les fenêtres de tables de poker sur l'écran, d'un clic ou avec Ctrl + Alt + R.
//
// Programme séparé de Pokboost, exprès. Les rooms interdisent qu'un logiciel contenant un solveur ou un
// calculateur d'équité tourne à côté du leur, même s'il est au repos. Celui-ci n'en contient aucun : il lit
// seulement le titre, la place et la taille des fenêtres, puis les déplace. Il ne regarde ni les cartes ni les
// mises, n'appuie sur aucun bouton des tables et ne donne aucun conseil.
//
// Compilé par scripts/build-range-tables.mjs avec le compilateur livré dans Windows (C# 5).
// Licence MIT © 2026 zewixxx

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Range-tables")]
[assembly: AssemblyProduct("Range-tables")]
[assembly: AssemblyDescription("Range les fenêtres de tables de poker sur l'écran. Aucune aide au jeu.")]
[assembly: AssemblyCopyright("Licence MIT © 2026 zewixxx")]
[assembly: AssemblyVersion("1.1.0.0")]
[assembly: AssemblyFileVersion("1.1.0.0")]

namespace RangeTables
{
    // ── Rooms : ce que chacune dit des outils de rangement ──────────────────────────────

    enum Rule
    {
        /// <summary>La room l'autorise par écrit.</summary>
        Allowed,
        /// <summary>La room demande qu'on lui pose la question avant.</summary>
        Ask,
        /// <summary>Aucune règle trouvée : le joueur décide, après avoir demandé.</summary>
        Unknown,
        /// <summary>Tout logiciel tiers, ou presque, est interdit.</summary>
        Forbidden,
    }

    sealed class Room
    {
        public readonly string Id, Name, Note, Tip, Source;
        public readonly Rule Rule;
        readonly Regex _path;

        Room(string id, string name, string path, Rule rule, string note, string tip, string source)
        {
            Id = id; Name = name; Rule = rule; Note = note; Tip = tip; Source = source;
            _path = new Regex(path, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        }

        // Règles relevées en décembre 2026. Une room peut les changer : le lien mène à la page officielle.
        public static readonly Room[] All =
        {
            new Room("pokerstars", "PokerStars", @"pokerstars", Rule.Allowed,
                "Autorisé : le guide de PokerStars (septembre 2026) permet les scripts qui rangent les tables.",
                "", "https://www.pokerstars.com/poker/room/prohibited/"),
            new Room("winamax", "Winamax", @"winamax", Rule.Ask,
                "Winamax demande l'accord de son service Intégrité du jeu pour un logiciel absent de sa liste.",
                "En attendant, son bouton en forme de grille, au-dessus des tables du Playground, les range et les met à la même taille. Avec plusieurs écrans, ouvre un deuxième Playground.",
                "https://www.winamax.fr/cgu-poker"),
            new Room("pmu", "PMU Poker", @"\\pmu[^\\]*\\", Rule.Unknown,
                "Aucune règle trouvée sur les outils de rangement : demande à leur service client avant de l'activer.",
                "", "https://poker.pmu.fr"),
            new Room("betclic", "Betclic", @"betclic", Rule.Unknown,
                "Aucune règle trouvée sur les outils de rangement : demande à leur service client avant de l'activer.",
                "", "https://www.betclic.fr"),
            new Room("unibet", "Unibet", @"unibet", Rule.Unknown,
                "Unibet interdit l'assistance en direct et surveille les programmes ouverts ; rien n'est dit du rangement des tables. Demande à leur service client avant de l'activer.",
                "", "https://www.unibet.fr"),
            new Room("ggpoker", "GGPoker", @"ggpoker|ggnet", Rule.Forbidden,
                "GGPoker interdit tout logiciel de poker ouvert à côté du sien, même celui-ci. Ferme Range-tables et range tes tables avec Windows (Win + une flèche, ou Win + Z sous Windows 11) ou FancyZones, de Microsoft.",
                "", "https://ggpoker.com"),
            new Room("partypoker", "PartyPoker", @"partypoker|partygaming", Rule.Forbidden,
                "PartyPoker n'accepte que quelques outils nommés dans son règlement, et celui-ci n'en fait pas partie. Ferme Range-tables avant de jouer.",
                "", "https://www.partypoker.com"),
        };

        public static Room Of(string file)
        {
            if (string.IsNullOrEmpty(file)) return null;
            foreach (Room room in All) if (room._path.IsMatch(file)) return room;
            return null;
        }
    }

    // ── Fenêtres trouvées ───────────────────────────────────────────────────────────────

    enum Kind { Table, Maybe, Other }

    sealed class Found
    {
        public IntPtr Handle;
        public string Title, Class, File;
        public Room Room;
        /// <summary>Ce qu'on voit à l'écran (taille retrouvée si la fenêtre est réduite).</summary>
        public Rectangle Frame;
        /// <summary>Forme normale de la fenêtre, même si elle est agrandie ou réduite.</summary>
        public double Shape;
        public Kind Kind;

        /// <summary>Programme et genre de fenêtre : de quoi reconnaître la même sorte de fenêtre plus tard.</summary>
        public string Key { get { return Path.GetFileName(File ?? "").ToLowerInvariant() + "|" + Class; } }

        public string Label(bool withRoom)
        {
            string title = Regex.Replace(Title, @"\s+-\s+(Logged In as|Connecté en tant que|Connecté).*$", "", RegexOptions.IgnoreCase);
            if (title.Length > 30) title = title.Substring(0, 29).TrimEnd(' ', '-') + "…";
            string room = Room != null ? Room.Name : Path.GetFileNameWithoutExtension(File ?? "");
            return (withRoom ? room + " · " : "") + title + " · " + Frame.Width + " × " + Frame.Height;
        }
    }

    static class Scanner
    {
        static readonly Regex NotTable = new Regex(
            @"\b(lobby|salon|accueil|home|caisse|cashier|d[ée]p[oô]t|deposit|connexion|log ?in|param[eè]tres|options|settings|historique|history|notes?|support|aide|help|mise à jour|update)\b",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        // Une table s'annonce par ses blindes (0,01 €/0,02 €), son jeu ou son tournoi.
        static readonly Regex TableTitle = new Regex(
            @"\btable\b|\d+([.,]\d+)?\s*[€$£]?\s*/\s*[€$£]?\s*\d+([.,]\d+)?|hold'?em|omaha|expresso|\bspin\b|twister|sit ?(&|and|et)? ?go|tournoi|tournament|blind",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        /// <summary>Une table, sûrement pas une table, ou à voir : d'après le titre et le genre de la fenêtre.</summary>
        public static Kind Judge(string title, string className, bool room, bool learned)
        {
            if (className == "PokerStarsTableFrameClass" || learned) return Kind.Table;
            if (NotTable.IsMatch(title)) return Kind.Other;
            return room && TableTitle.IsMatch(title) ? Kind.Table : Kind.Maybe;
        }

        static readonly HashSet<string> Shell = new HashSet<string> { "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Windows.UI.Core.CoreWindow" };

        /// <summary>Fenêtres des rooms ; avec `all`, aussi celles des autres programmes, pour que le joueur en coche une lui-même.</summary>
        public static List<Found> Find(bool all, ICollection<string> learned)
        {
            List<Found> list = new List<Found>();
            uint self = (uint)Process.GetCurrentProcess().Id;
            Dictionary<uint, string> files = new Dictionary<uint, string>();
            Native.EnumWindows(delegate(IntPtr h, IntPtr _)
            {
                if (!Native.IsWindowVisible(h) || Native.Cloaked(h)) return true;
                uint pid;
                Native.GetWindowThreadProcessId(h, out pid);
                if (pid == 0 || pid == self) return true;
                string file;
                if (!files.TryGetValue(pid, out file)) files[pid] = file = Native.ProcessFile(pid);
                Room room = Room.Of(file);
                if (room == null && !all) return true;
                int style = Native.GetWindowLong(h, Native.GWL_EXSTYLE);
                if ((style & Native.WS_EX_TOOLWINDOW) != 0) return true;
                string title = Native.Text(h), name = Native.ClassName(h);
                if (title.Length == 0 || Shell.Contains(name)) return true;
                // Réduite, une fenêtre n'a plus de taille : on prend celle qu'elle retrouvera.
                bool iconic = Native.IsIconic(h);
                Rectangle normal = Native.Normal(h), frame = iconic ? normal : Native.Frame(h);
                double scale = Monitors.Of(h).Scale;
                if (frame.Width < 300 * scale || frame.Height < 180 * scale) return true;
                Rectangle shape = iconic || Native.IsZoomed(h) ? normal : frame;
                Found found = new Found { Handle = h, Title = title, Class = name, File = file, Room = room, Frame = frame, Shape = shape.Width / (double)Math.Max(1, shape.Height) };
                found.Kind = Judge(title, name, room != null, learned.Contains(found.Key));
                list.Add(found);
                return true;
            }, IntPtr.Zero);

            // Aucun titre parlant dans ce programme : la plus grande fenêtre est sûrement le lobby, les autres des tables.
            foreach (IGrouping<string, Found> program in list.Where(f => f.Room != null).GroupBy(f => f.File))
            {
                if (program.Any(f => f.Kind == Kind.Table)) continue;
                List<Found> maybes = program.Where(f => f.Kind == Kind.Maybe).OrderByDescending(f => (long)f.Frame.Width * f.Frame.Height).ToList();
                if (maybes.Count >= 2) foreach (Found f in maybes.Skip(1)) f.Kind = Kind.Table;
            }
            return list;
        }

        /// <summary>Rooms dont le programme tourne, même sans table ouverte.</summary>
        public static List<Room> Running()
        {
            HashSet<Room> rooms = new HashSet<Room>();
            foreach (Process process in Process.GetProcesses())
            {
                using (process)
                {
                    Room room = Room.Of(Native.ProcessFile((uint)process.Id));
                    if (room != null) rooms.Add(room);
                }
            }
            return Room.All.Where(rooms.Contains).ToList();
        }
    }

    // ── Écrans ──────────────────────────────────────────────────────────────────────────

    sealed class Monitor
    {
        public IntPtr Handle;
        public Rectangle Work;
        public bool Primary;
        public double Scale;
        public int Number;
        public string Label() { return "Écran " + Number + (Primary ? " (principal)" : "") + ", " + Work.Width + " × " + Work.Height; }
    }

    static class Monitors
    {
        public static List<Monitor> All()
        {
            List<Monitor> list = new List<Monitor>();
            Native.EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr handle, IntPtr dc, ref Native.RECT r, IntPtr data)
            {
                list.Add(Info(handle));
                return true;
            }, IntPtr.Zero);
            // De gauche à droite, comme sur le bureau.
            list = list.OrderBy(m => m.Work.X).ThenBy(m => m.Work.Y).ToList();
            for (int i = 0; i < list.Count; i++) list[i].Number = i + 1;
            return list;
        }

        public static Monitor Of(IntPtr window) { return Info(Native.MonitorFromWindow(window, 2)); }

        static Monitor Info(IntPtr handle)
        {
            Native.MONITORINFO info = new Native.MONITORINFO();
            info.cbSize = Marshal.SizeOf(typeof(Native.MONITORINFO));
            Native.GetMonitorInfo(handle, ref info);
            uint x = 96, y = 96;
            try { Native.GetDpiForMonitor(handle, 0, out x, out y); } catch (DllNotFoundException) { } catch (EntryPointNotFoundException) { }
            return new Monitor { Handle = handle, Work = info.rcWork.ToRectangle(), Primary = (info.dwFlags & 1) != 0, Scale = x / 96.0 };
        }
    }

    // ── Calcul du rangement ─────────────────────────────────────────────────────────────

    static class Tiling
    {
        /// <summary>Largeur confortable d'une table, en pixels à 100 % : en dessous, montants et cartes deviennent petits.</summary>
        public const int Comfortable = 480;

        static double Median(double[] values)
        {
            double[] sorted = values.OrderBy(v => v).ToArray();
            int half = sorted.Length / 2;
            return sorted.Length % 2 == 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
        }

        /// <summary>Meilleure grille : celle qui donne les plus grandes tables en gardant leurs proportions.</summary>
        public static void Best(Rectangle area, int count, double aspect, int gap, out int columns, out int rows, out double width)
        {
            columns = 1; rows = count; width = 0;
            int empty = int.MaxValue;
            for (int c = 1; c <= count; c++)
            {
                int r = (count + c - 1) / c;
                double cellWidth = (area.Width - gap * (c + 1)) / (double)c, cellHeight = (area.Height - gap * (r + 1)) / (double)r;
                if (cellWidth < 1 || cellHeight < 1) continue;
                double w = Math.Min(cellWidth, cellHeight * aspect);
                int free = c * r - count;
                if (w > width + 0.5 || (Math.Abs(w - width) <= 0.5 && free < empty)) { width = w; columns = c; rows = r; empty = free; }
            }
        }

        /// <summary>Cases de la grille, une par table, centrées ensemble dans la zone utile de l'écran.</summary>
        public static Rectangle[] Grid(Rectangle area, double[] aspects, int gap, out int columns, out int rows)
        {
            double aspect = Median(aspects), width;
            Best(area, aspects.Length, aspect, gap, out columns, out rows, out width);
            int w = Math.Max(1, (int)Math.Floor(width)), h = Math.Max(1, (int)Math.Floor(width / aspect));
            int left = area.X + (area.Width - columns * w - gap * (columns - 1)) / 2, top = area.Y + (area.Height - rows * h - gap * (rows - 1)) / 2;
            Rectangle[] cells = new Rectangle[aspects.Length];
            for (int i = 0; i < cells.Length; i++) cells[i] = new Rectangle(left + i % columns * (w + gap), top + i / columns * (h + gap), w, h);
            return cells;
        }

        /// <summary>Pile : toutes les tables à la même taille, décalées pour que chaque barre de titre reste visible.</summary>
        public static Rectangle[] Stack(Rectangle area, double[] aspects, int step)
        {
            double aspect = Median(aspects);
            int shift = step * Math.Max(0, aspects.Length - 1);
            // Beaucoup de tables : on resserre le décalage plutôt que de rapetisser les tables.
            if (shift > area.Width / 3) step = Math.Max(4, area.Width / 3 / Math.Max(1, aspects.Length - 1));
            shift = step * Math.Max(0, aspects.Length - 1);
            double w = Math.Min(area.Width - shift, (area.Height - shift) * aspect);
            int width = Math.Max(1, (int)w), height = Math.Max(1, (int)(w / aspect));
            int left = area.X + (area.Width - width - shift) / 2, top = area.Y + (area.Height - height - shift) / 2;
            return aspects.Select((a, i) => new Rectangle(left + i * step, top + i * step, width, height)).ToArray();
        }

        /// <summary>Place de la case `index` sur un axe : serrées et centrées si elles tiennent, sinon réparties d'un bord à l'autre.</summary>
        public static int Spread(int start, int length, int size, int gap, int count, int index)
        {
            int total = count * size + (count - 1) * gap;
            if (total <= length) return start + (length - total) / 2 + index * (size + gap);
            return count == 1 ? start : start + (int)Math.Round(index * (length - size) / (double)(count - 1));
        }

        /// <summary>Place une table dans sa case sans changer ses proportions.</summary>
        public static Rectangle Fit(Rectangle cell, double aspect)
        {
            double w = Math.Min(cell.Width, cell.Height * aspect), h = w / aspect;
            return new Rectangle(cell.X + (int)((cell.Width - w) / 2), cell.Y + (int)((cell.Height - h) / 2), Math.Max(1, (int)w), Math.Max(1, (int)h));
        }

        /// <summary>Qui va où : chaque table reste le plus près possible de sa place (affectation de coût minimal).</summary>
        public static int[] Assign(Rectangle[] from, Rectangle[] to)
        {
            int n = from.Length;
            double[,] cost = new double[n + 1, n + 1];
            for (int i = 0; i < n; i++) for (int j = 0; j < n; j++)
            {
                double dx = from[i].X + from[i].Width / 2.0 - to[j].X - to[j].Width / 2.0, dy = from[i].Y + from[i].Height / 2.0 - to[j].Y - to[j].Height / 2.0;
                cost[i + 1, j + 1] = dx * dx + dy * dy;
            }
            double[] u = new double[n + 1], v = new double[n + 1];
            int[] owner = new int[n + 1], way = new int[n + 1];
            for (int i = 1; i <= n; i++)
            {
                owner[0] = i;
                int column = 0;
                double[] slack = Enumerable.Repeat(double.PositiveInfinity, n + 1).ToArray();
                bool[] used = new bool[n + 1];
                do
                {
                    used[column] = true;
                    int row = owner[column], next = 0;
                    double delta = double.PositiveInfinity;
                    for (int j = 1; j <= n; j++) if (!used[j])
                    {
                        double reduced = cost[row, j] - u[row] - v[j];
                        if (reduced < slack[j]) { slack[j] = reduced; way[j] = column; }
                        if (slack[j] < delta) { delta = slack[j]; next = j; }
                    }
                    for (int j = 0; j <= n; j++) if (used[j]) { u[owner[j]] += delta; v[j] -= delta; } else slack[j] -= delta;
                    column = next;
                } while (owner[column] != 0);
                do { int previous = way[column]; owner[column] = owner[previous]; column = previous; } while (column != 0);
            }
            int[] result = new int[n];
            for (int j = 1; j <= n; j++) result[owner[j] - 1] = j - 1;
            return result;
        }

        /// <summary>Combien de tables tiennent à une largeur confortable sur cet écran.</summary>
        public static int ComfortableCount(Monitor monitor, double aspect, int gap)
        {
            int count = 0;
            for (int n = 1; n <= 24; n++)
            {
                int c, r; double w;
                Best(monitor.Work, n, aspect, gap, out c, out r, out w);
                if (w / monitor.Scale < Comfortable) break;
                count = n;
            }
            return Math.Max(1, count);
        }

        /// <summary>Partage les tables entre plusieurs écrans pour que la plus petite soit la plus grande possible.</summary>
        public static int[] Share(List<Monitor> monitors, double aspect, int tables, int gap)
        {
            int[] shares = new int[monitors.Count];
            for (int k = 0; k < tables; k++)
            {
                int best = 0; double bestWidth = -1;
                for (int m = 0; m < monitors.Count; m++)
                {
                    int c, r; double w;
                    Best(monitors[m].Work, shares[m] + 1, aspect, gap, out c, out r, out w);
                    double readable = w / monitors[m].Scale;
                    if (readable > bestWidth) { bestWidth = readable; best = m; }
                }
                shares[best]++;
            }
            return shares;
        }
    }

    // ── Déplacement des fenêtres ────────────────────────────────────────────────────────

    sealed class Outcome
    {
        public int Moved, Refused, Crowded, Columns, Rows, Width, Height, ComfortableMax;
        public bool Stacked, Small;
        public List<int> Screens = new List<int>();

        public string Message()
        {
            if (Moved == 0) return Refused > 0 ? "Windows a refusé de déplacer ces fenêtres : leur programme tourne en administrateur." : "Aucune table à ranger.";
            StringBuilder text = new StringBuilder();
            text.Append(Moved).Append(Moved > 1 ? " tables " : " table ").Append(Stacked ? (Moved > 1 ? "empilées" : "placée") : (Moved > 1 ? "rangées" : "rangée"));
            text.Append(Screens.Count > 1 ? " sur " + Screens.Count + " écrans" : " sur l'écran " + Screens[0]);
            if (!Stacked && Screens.Count == 1) text.Append(" : ").Append(Columns).Append(" × ").Append(Rows).Append(", ").Append(Width).Append(" × ").Append(Height).Append(" chacune.");
            else text.Append(", ").Append(Width).Append(" × ").Append(Height).Append(" chacune.");
            if (Refused > 0) text.Append("\n").Append(Refused).Append(Refused > 1 ? " fenêtres n'ont pas bougé" : " fenêtre n'a pas bougé").Append(" : leur programme tourne en administrateur.");
            if (Crowded > 0) text.Append("\nElles se chevauchent un peu : la room ne permet pas de tables plus petites. Essaie la pile, ou ").Append(ComfortableMax).Append(ComfortableMax > 1 ? " tables." : " table.");
            else if (Small && !Stacked) text.Append("\nElles sont petites. Pour des cartes bien lisibles, reste à ").Append(ComfortableMax).Append(ComfortableMax > 1 ? " tables" : " table").Append(" sur cet écran, ou passe en pile.");
            return text.ToString();
        }
    }

    sealed class Arranger
    {
        sealed class Saved { public IntPtr Handle; public Native.WINDOWPLACEMENT Placement; public Rectangle Outer; }
        List<Saved> _undo;

        public bool CanUndo { get { return _undo != null && _undo.Count > 0; } }

        /// <summary>`screen` : 0 = l'écran où se trouvent la plupart des tables, -1 = tous les écrans, sinon le numéro de l'écran.</summary>
        public Outcome Arrange(List<Found> tables, bool stack, int screen)
        {
            Outcome outcome = new Outcome { Stacked = stack };
            tables = tables.Where(t => Native.IsWindow(t.Handle) && !Native.IsHungAppWindow(t.Handle)).ToList();
            if (tables.Count == 0) return outcome;
            List<Monitor> monitors = Monitors.All();
            List<Monitor> targets = screen == -1 ? monitors : new List<Monitor> { Pick(monitors, tables, screen) };
            int gap = (int)Math.Round(2 * targets[0].Scale);
            int[] shares = Tiling.Share(targets, Limit(tables.Average(t => t.Shape)), tables.Count, gap);

            _undo = tables.Select(t => new Saved { Handle = t.Handle, Placement = Native.Placement(t.Handle), Outer = Native.Outer(t.Handle) }).ToList();
            foreach (Found t in tables) Native.Restore(t.Handle);

            // Chaque écran reçoit les tables qui s'y trouvent déjà, puis les plus proches.
            List<Found> waiting = new List<Found>(tables);
            for (int m = 0; m < targets.Count; m++)
            {
                if (shares[m] == 0) continue;
                Monitor monitor = targets[m];
                List<Found> mine = waiting.OrderBy(t => Distance(t.Frame, monitor.Work)).Take(shares[m]).ToList();
                foreach (Found t in mine) waiting.Remove(t);
                outcome.Screens.Add(monitor.Number);
                Place(mine, monitor, gap, stack, outcome);
            }
            return outcome;
        }

        /// <summary>
        /// Une room impose souvent la forme et la taille minimale de ses tables. On les pose, on regarde la forme
        /// qu'elles ont vraiment prise, et on recalcule jusqu'à ce que la grille tombe juste.
        /// </summary>
        void Place(List<Found> tables, Monitor monitor, int gap, bool stack, Outcome outcome)
        {
            Rectangle[] start = tables.Select(t => t.Frame).ToArray();
            double[] shapes = tables.Select(t => Limit(t.Shape)).ToArray();
            Rectangle[] seats = null, now = null;
            int[] order = null;
            int columns = 0, rows = 0;
            for (int round = 0; round < 5; round++)
            {
                Rectangle[] cells = stack ? Tiling.Stack(monitor.Work, shapes, (int)(30 * monitor.Scale)) : Tiling.Grid(monitor.Work, shapes, gap, out columns, out rows);
                order = Tiling.Assign(start, cells);
                seats = order.Select(k => cells[k]).ToArray();
                for (int i = 0; i < tables.Count; i++) Native.MoveFrame(tables[i].Handle, Tiling.Fit(seats[i], shapes[i]));
                Thread.Sleep(60);
                now = tables.Select(t => Native.Frame(t.Handle)).ToArray();
                double[] real = now.Select(r => Limit(r.Width / (double)Math.Max(1, r.Height))).ToArray();
                bool settled = true;
                for (int i = 0; i < tables.Count; i++) if (Math.Abs(real[i] - shapes[i]) > 0.01 * shapes[i]) { settled = false; shapes[i] = real[i]; }
                if (settled) break;
            }

            outcome.Columns = columns; outcome.Rows = rows; outcome.Stacked = stack;
            // Plus grandes que leur case : la room ne permet pas plus petit. On les répartit sur tout l'écran, avec un chevauchement égal partout.
            if (!stack && now.Where((r, i) => r.Width > seats[i].Width + 4 || r.Height > seats[i].Height + 4).Any())
            {
                int w = now.Max(r => r.Width), h = now.Max(r => r.Height);
                for (int i = 0; i < tables.Count; i++)
                    seats[i] = new Rectangle(Tiling.Spread(monitor.Work.X, monitor.Work.Width, w, gap, columns, order[i] % columns), Tiling.Spread(monitor.Work.Y, monitor.Work.Height, h, gap, rows, order[i] / columns), w, h);
                outcome.Crowded = tables.Count;
            }
            for (int i = 0; i < tables.Count; i++)
            {
                Rectangle cell = seats[i];
                // Restée à sa place de départ alors qu'elle devait bouger : Windows a refusé.
                if (now[i] == start[i] && (Math.Abs(now[i].X - cell.X) > 8 || Math.Abs(now[i].Y - cell.Y) > 8)) { outcome.Refused++; continue; }
                outcome.Moved++;
                Point place = new Point(cell.X + (cell.Width - now[i].Width) / 2, cell.Y + (cell.Height - now[i].Height) / 2);
                if (Math.Abs(place.X - now[i].X) > 1 || Math.Abs(place.Y - now[i].Y) > 1) Native.MoveFrame(tables[i].Handle, new Rectangle(place, now[i].Size));
                outcome.Width = now[i].Width; outcome.Height = now[i].Height;
            }
            double width = now.Average(r => r.Width) / monitor.Scale;
            if (width < Tiling.Comfortable) outcome.Small = true;
            outcome.ComfortableMax = Tiling.ComfortableCount(monitor, Limit(now.Average(r => r.Width / (double)Math.Max(1, r.Height))), gap);
        }

        /// <summary>Une fenêtre presque plate ou toute en hauteur n'est pas une table : on garde une forme raisonnable.</summary>
        static double Limit(double shape) { return Math.Max(0.5, Math.Min(3, shape)); }

        public int Undo()
        {
            int restored = 0;
            foreach (Saved saved in _undo ?? new List<Saved>())
            {
                if (!Native.IsWindow(saved.Handle)) continue;
                Native.WINDOWPLACEMENT placement = saved.Placement;
                Native.SetWindowPlacement(saved.Handle, ref placement);
                if (placement.showCmd != Native.SW_SHOWMINIMIZED && placement.showCmd != Native.SW_SHOWMAXIMIZED)
                    Native.SetWindowPos(saved.Handle, IntPtr.Zero, saved.Outer.X, saved.Outer.Y, saved.Outer.Width, saved.Outer.Height, Native.SWP_NOZORDER | Native.SWP_NOACTIVATE);
                restored++;
            }
            _undo = null;
            return restored;
        }

        static double Distance(Rectangle a, Rectangle b)
        {
            double dx = a.X + a.Width / 2.0 - b.X - b.Width / 2.0, dy = a.Y + a.Height / 2.0 - b.Y - b.Height / 2.0;
            return dx * dx + dy * dy;
        }

        static Monitor Pick(List<Monitor> monitors, List<Found> tables, int screen)
        {
            Monitor chosen = monitors.FirstOrDefault(m => m.Number == screen);
            if (chosen != null) return chosen;
            return monitors.OrderByDescending(m => tables.Sum(t => { Rectangle r = Rectangle.Intersect(t.Frame, m.Work); return (long)r.Width * r.Height; })).ThenByDescending(m => m.Primary).First();
        }
    }

    // ── Réglages du joueur ──────────────────────────────────────────────────────────────

    /// <summary>Rooms activées par le joueur, mode de rangement, et genre des fenêtres qu'il a cochées lui-même. Aucun titre n'est gardé.</summary>
    sealed class Settings
    {
        public readonly HashSet<string> Enabled = new HashSet<string>();
        public readonly HashSet<string> Learned = new HashSet<string>();
        public bool Stack;
        public int Screen;

        static string Folder { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Range-tables"); } }
        static string FilePath { get { return Path.Combine(Folder, "reglages.txt"); } }

        public bool IsOn(Room room) { return room != null && (room.Rule == Rule.Allowed || (room.Rule != Rule.Forbidden && Enabled.Contains(room.Id))); }

        public static Settings Load()
        {
            Settings s = new Settings();
            try
            {
                foreach (string line in File.ReadAllLines(FilePath))
                {
                    int at = line.IndexOf('=');
                    if (at < 0) continue;
                    string key = line.Substring(0, at), value = line.Substring(at + 1);
                    if (key == "rooms") foreach (string id in value.Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries)) s.Enabled.Add(id);
                    else if (key == "connues") foreach (string k in value.Split(new[] { ';' }, StringSplitOptions.RemoveEmptyEntries)) s.Learned.Add(k);
                    else if (key == "mode") s.Stack = value == "pile";
                    else if (key == "ecran") int.TryParse(value, out s.Screen);
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            return s;
        }

        public void Save()
        {
            try
            {
                Directory.CreateDirectory(Folder);
                File.WriteAllLines(FilePath, new[]
                {
                    "rooms=" + string.Join(",", Enabled.ToArray()),
                    "connues=" + string.Join(";", Learned.ToArray()),
                    "mode=" + (Stack ? "pile" : "mosaique"),
                    "ecran=" + Screen,
                });
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    // ── Fenêtre du programme ────────────────────────────────────────────────────────────

    static class Theme
    {
        public static readonly Color Back = Color.FromArgb(0x0b, 0x0f, 0x14), Panel = Color.FromArgb(0x17, 0x1d, 0x26), Line = Color.FromArgb(0x32, 0x3d, 0x4c);
        public static readonly Color Text = Color.FromArgb(0xf2, 0xf5, 0xfa), Soft = Color.FromArgb(0xb3, 0xbd, 0xcc);
        public static readonly Color Hot = Color.FromArgb(0xff, 0x8a, 0x52), Ink = Color.FromArgb(0x1a, 0x0a, 0x03), Alert = Color.FromArgb(0xff, 0x80, 0x88);

        public static Button Button(string text, bool primary)
        {
            Button button = new Button
            {
                Text = text,
                FlatStyle = FlatStyle.Flat,
                AutoSize = !primary,
                Cursor = Cursors.Hand,
                UseVisualStyleBackColor = false,
                Margin = new Padding(0, 4, 8, 4),
                Padding = primary ? Padding.Empty : new Padding(8, 3, 8, 3),
                BackColor = primary ? Hot : Panel,
                ForeColor = primary ? Ink : Text,
            };
            button.FlatAppearance.BorderColor = primary ? Hot : Line;
            button.FlatAppearance.MouseOverBackColor = primary ? Color.FromArgb(0xff, 0xa3, 0x77) : Line;
            return button;
        }
    }

    sealed class MainForm : Form
    {
        const int Hotkey = 1, DisplayChange = 0x007E;
        readonly Settings _settings = Settings.Load();
        readonly Arranger _arranger = new Arranger();
        readonly Dictionary<IntPtr, bool> _choices = new Dictionary<IntPtr, bool>();
        List<Found> _found = new List<Found>();
        List<Room> _running = new List<Room>();
        string _signature;
        int _ticks;
        bool _filling;

        readonly Label _status, _result;
        readonly Button _arrange, _undo;
        readonly CheckedListBox _list;
        readonly CheckBox _all;
        readonly RadioButton _grid, _stack;
        readonly ComboBox _screens;
        readonly FlowLayoutPanel _rooms, _page;
        readonly System.Windows.Forms.Timer _timer;
        readonly NotifyIcon _tray;

        public MainForm()
        {
            Text = "Range-tables";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            AutoScaleDimensions = new SizeF(96, 96);
            AutoScaleMode = AutoScaleMode.Dpi;
            Font = new Font("Segoe UI", 9.75f);
            BackColor = Theme.Back;
            ForeColor = Theme.Text;
            ClientSize = new Size(460, 690);
            MinimumSize = new Size(440, 480);
            StartPosition = FormStartPosition.CenterScreen;

            _page = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoScroll = true, Padding = new Padding(20, 16, 20, 16), BackColor = Theme.Back };
            Controls.Add(_page);

            _page.Controls.Add(new Label { Text = "Ranger mes tables", Font = new Font("Segoe UI Semibold", 17f), AutoSize = true, Margin = new Padding(0, 0, 0, 4) });
            _status = Line("", Theme.Soft);
            _page.Controls.Add(_status);

            _arrange = Theme.Button("Ranger maintenant", true);
            _arrange.Font = new Font("Segoe UI Semibold", 12f);
            _arrange.Height = 50;
            _arrange.Margin = new Padding(0, 14, 0, 2);
            _arrange.Click += delegate { ArrangeNow(); };
            _arrange.EnabledChanged += delegate
            {
                _arrange.BackColor = _arrange.Enabled ? Theme.Hot : Theme.Panel;
                _arrange.FlatAppearance.BorderColor = _arrange.Enabled ? Theme.Hot : Theme.Line;
            };
            _page.Controls.Add(_arrange);
            _page.Controls.Add(Line("Ou Ctrl + Alt + R, depuis n'importe quelle fenêtre.", Theme.Soft));

            _result = Line("", Theme.Text);
            _result.Margin = new Padding(0, 10, 0, 0);
            _page.Controls.Add(_result);

            _rooms = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Margin = new Padding(0, 4, 0, 6) };
            _page.Controls.Add(_rooms);

            FlowLayoutPanel modes = Row();
            _grid = new RadioButton { Text = "Mosaïque", AutoSize = true, Checked = !_settings.Stack, Margin = new Padding(0, 8, 12, 4) };
            _stack = new RadioButton { Text = "Pile", AutoSize = true, Checked = _settings.Stack, Margin = new Padding(0, 8, 16, 4) };
            _stack.CheckedChanged += delegate { _settings.Stack = _stack.Checked; _settings.Save(); };
            _screens = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, FlatStyle = FlatStyle.Flat, BackColor = Theme.Panel, ForeColor = Theme.Text, Width = 230, Margin = new Padding(0, 4, 0, 4) };
            _screens.SelectedIndexChanged += delegate { if (!_filling) { _settings.Screen = ScreenValue(); _settings.Save(); } };
            modes.Controls.AddRange(new Control[] { _grid, _stack, _screens });
            _page.Controls.Add(modes);

            _list = new CheckedListBox { CheckOnClick = true, BorderStyle = BorderStyle.FixedSingle, BackColor = Theme.Panel, ForeColor = Theme.Text, IntegralHeight = false, Height = 150, Margin = new Padding(0, 8, 0, 2) };
            _list.ItemCheck += delegate(object sender, ItemCheckEventArgs e) { if (!_filling) _choices[((Item)_list.Items[e.Index]).Found.Handle] = e.NewValue == CheckState.Checked; };
            _page.Controls.Add(_list);
            _all = new CheckBox { Text = "Montrer toutes les fenêtres", AutoSize = true, ForeColor = Theme.Soft, Margin = new Padding(0, 2, 0, 4) };
            _all.CheckedChanged += delegate { Rescan(true); };
            _page.Controls.Add(_all);

            _undo = Theme.Button("Annuler le rangement", false);
            _undo.Visible = false;
            _undo.Click += delegate
            {
                int count = _arranger.Undo();
                _undo.Visible = false;
                _result.Text = count > 1 ? "Les tables ont repris leur place." : "La table a repris sa place.";
            };
            _page.Controls.Add(_undo);

            Label promise = Line("Range-tables lit seulement le titre, la place et la taille des fenêtres. Il ne regarde ni les cartes ni les mises, et ne donne aucun conseil.", Theme.Soft);
            promise.Margin = new Padding(0, 14, 0, 0);
            _page.Controls.Add(promise);

            _tray = new NotifyIcon { Icon = Icon, Text = "Range-tables", Visible = false };
            _timer = new System.Windows.Forms.Timer { Interval = 2000 };
            _timer.Tick += delegate { if (WindowState != FormWindowState.Minimized) Rescan(false); };
            _page.ClientSizeChanged += delegate { Fit(); };
        }

        static Label Line(string text, Color color) { return new Label { Text = text, ForeColor = color, AutoSize = true, Margin = new Padding(0, 2, 0, 0), UseMnemonic = false }; }

        static FlowLayoutPanel Row() { return new FlowLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = true, Margin = new Padding(0, 8, 0, 0) }; }

        /// <summary>Textes et listes prennent la largeur disponible, sans jamais déborder.</summary>
        void Fit()
        {
            int width = Math.Max(200, _page.ClientSize.Width - _page.Padding.Horizontal - (_page.VerticalScroll.Visible ? 4 : SystemInformation.VerticalScrollBarWidth + 4));
            foreach (Control control in _page.Controls.Cast<Control>().Concat(_rooms.Controls.Cast<Control>()))
            {
                if (control == _arrange || control == _list) control.Width = width;
                else if (control is Label || control is FlowLayoutPanel) control.MaximumSize = new Size(width, 0);
            }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            int dark = 1;
            try
            {
                Native.DwmSetWindowAttribute(Handle, 20, ref dark, 4);
                // Barres de défilement sombres, comme le reste.
                foreach (Control control in new Control[] { _page, _list }) Native.SetWindowTheme(control.Handle, "DarkMode_Explorer", null);
            }
            catch (DllNotFoundException) { }
            if (!Native.RegisterHotKey(Handle, Hotkey, Native.MOD_CONTROL | Native.MOD_ALT | Native.MOD_NOREPEAT, (uint)Keys.R))
                _result.Text = "Le raccourci Ctrl + Alt + R est déjà pris par un autre programme : utilise le bouton.";
        }

        protected override void OnHandleDestroyed(EventArgs e)
        {
            Native.UnregisterHotKey(Handle, Hotkey);
            base.OnHandleDestroyed(e);
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            Fit();
            Rescan(true);
            _timer.Start();
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            _tray.Visible = false;
            base.OnFormClosed(e);
        }

        protected override void WndProc(ref Message m)
        {
            if ((m.Msg == Native.WM_HOTKEY && m.WParam.ToInt32() == Hotkey) || m.Msg == (int)Program.ArrangeMessage) ArrangeNow();
            else if (m.Msg == (int)Program.ShowMessage) { if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); }
            else if (m.Msg == DisplayChange && _timer != null) Rescan(true);
            base.WndProc(ref m);
        }

        sealed class Item
        {
            public Found Found;
            public string Text;
            public override string ToString() { return Text; }
        }

        /// <summary>0 = l'écran où sont les tables, -1 = tous les écrans, sinon le numéro de l'écran.</summary>
        int ScreenValue() { return _screens.SelectedIndex <= 0 ? 0 : _screens.SelectedIndex == _screens.Items.Count - 1 ? -1 : _screens.SelectedIndex; }

        bool Chosen(Found found)
        {
            bool chosen;
            return _choices.TryGetValue(found.Handle, out chosen) ? chosen : found.Kind == Kind.Table && (_settings.IsOn(found.Room) || _settings.Learned.Contains(found.Key));
        }

        void Rescan(bool force)
        {
            if (force || _ticks++ % 5 == 0) _running = Scanner.Running();
            _found = Scanner.Find(_all.Checked, _settings.Learned)
                .Where(f => _all.Checked || _settings.IsOn(f.Room) || _settings.Learned.Contains(f.Key))
                .OrderBy(f => f.Room == null).ThenBy(f => f.Frame.Y).ThenBy(f => f.Frame.X).ToList();
            List<Monitor> monitors = Monitors.All();
            string signature = string.Join("|", _found.Select(f => f.Handle + f.Label(true) + f.Kind)) + "/" + string.Join(",", _running.Select(r => r.Id)) + "/" + string.Join(",", _settings.Enabled) + "/" + string.Join(";", monitors.Select(m => m.Label()));
            if (signature != _signature)
            {
                _signature = signature;
                Fill(monitors);
                ShowRooms();
            }
            ShowStatus(monitors);
        }

        void Fill(List<Monitor> monitors)
        {
            _filling = true;
            _list.BeginUpdate();
            _list.Items.Clear();
            // Le nom de la room n'est utile que s'il y en a plusieurs.
            bool several = _found.Select(f => f.Room != null ? f.Room.Name : f.File).Distinct().Count() > 1;
            foreach (Found found in _found) _list.Items.Add(new Item { Found = found, Text = found.Label(several) }, Chosen(found));
            _list.EndUpdate();
            _screens.Items.Clear();
            _screens.Items.Add("L'écran où sont les tables");
            foreach (Monitor monitor in monitors) _screens.Items.Add(monitor.Label());
            if (monitors.Count > 1) _screens.Items.Add("Tous les écrans");
            _screens.SelectedIndex = monitors.Count < 2 ? 0 : _settings.Screen == -1 ? _screens.Items.Count - 1 : _settings.Screen > 0 && _settings.Screen <= monitors.Count ? _settings.Screen : 0;
            _screens.Visible = monitors.Count > 1;
            _filling = false;
        }

        void ShowStatus(List<Monitor> monitors)
        {
            List<Found> chosen = _found.Where(Chosen).ToList();
            Room forbidden = _running.FirstOrDefault(r => r.Rule == Rule.Forbidden);
            List<string> off = _running.Where(r => r.Rule != Rule.Forbidden && !_settings.IsOn(r)).Select(r => r.Name).ToList();
            _arrange.Enabled = forbidden == null;
            _status.ForeColor = forbidden != null ? Theme.Alert : Theme.Soft;
            if (forbidden != null) { _status.Text = forbidden.Note; _result.Text = ""; }
            else if (chosen.Count > 0)
            {
                Monitor monitor = monitors.OrderByDescending(m => chosen.Sum(f => Overlap(f.Frame, m.Work))).First();
                double aspect = chosen.Average(f => Math.Max(0.5, Math.Min(3, f.Shape)));
                int max = Tiling.ComfortableCount(monitor, aspect, 2);
                _status.Text = chosen.Count + (chosen.Count > 1 ? " tables trouvées" : " table trouvée") + ". Sur l'écran " + monitor.Number + ", " + (max > 1 ? max + " tables tiennent" : "une seule table tient") + " à une taille confortable.";
            }
            else if (_found.Count > 0) _status.Text = "Coche les tables à ranger.";
            else if (off.Count > 0) _status.Text = "Les tables de " + string.Join(" et de ", off) + " ne sont pas rangées pour l'instant : la raison est plus bas.";
            else _status.Text = "Aucune table ouverte. Ouvre tes tables : elles apparaîtront ici.";
        }

        static long Overlap(Rectangle a, Rectangle b) { Rectangle r = Rectangle.Intersect(a, b); return (long)r.Width * r.Height; }

        /// <summary>Rooms ouvertes qui demandent une décision : ce que dit leur règlement, et quoi faire.</summary>
        void ShowRooms()
        {
            _rooms.SuspendLayout();
            _rooms.Controls.Clear();
            foreach (Room found in _running)
            {
                Room room = found;
                if (room.Rule == Rule.Allowed || room.Rule == Rule.Forbidden) continue;
                bool on = _settings.IsOn(room);
                _rooms.Controls.Add(new Label { Text = room.Name + (on ? " : activé par toi" : " : pas encore activé"), Font = new Font("Segoe UI Semibold", 10.5f), AutoSize = true, Margin = new Padding(0, 12, 0, 2) });
                _rooms.Controls.Add(Line(room.Note + (on || room.Tip.Length == 0 ? "" : " " + room.Tip), Theme.Soft));
                FlowLayoutPanel actions = Row();
                actions.Margin = new Padding(0, 4, 0, 0);
                if (on) actions.Controls.Add(OnClick(Theme.Button("Désactiver", false), delegate { _settings.Enabled.Remove(room.Id); _settings.Save(); Rescan(true); }));
                else
                {
                    if (room.Id == "winamax") actions.Controls.Add(OnClick(Theme.Button("Copier un message pour leur demander", false), delegate { CopyRequest(); }));
                    actions.Controls.Add(OnClick(Theme.Button(room.Rule == Rule.Ask ? "J'ai leur accord" : "Activer quand même", false), delegate { Enable(room); }));
                }
                actions.Controls.Add(OnClick(Theme.Button("Lire leur règlement", false), delegate { Open(room.Source); }));
                _rooms.Controls.Add(actions);
            }
            _rooms.ResumeLayout();
            Fit();
        }

        static Button OnClick(Button button, EventHandler action) { button.Click += action; return button; }

        void Enable(Room room)
        {
            string question = room.Rule == Rule.Ask
                ? "Le service Intégrité du jeu de " + room.Name + " t'a-t-il répondu qu'il accepte ce programme ?\n\nSans son accord, ton compte peut être fermé."
                : room.Note + "\n\nActiver quand même le rangement de ses tables ?";
            if (MessageBox.Show(this, question, room.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            _settings.Enabled.Add(room.Id);
            _settings.Save();
            Rescan(true);
        }

        void CopyRequest()
        {
            const string message = "Bonjour,\r\n\r\n"
                + "J'aimerais utiliser pendant mes sessions un petit programme, Range-tables, qui range les fenêtres de mes tables sur mon écran quand j'appuie sur un bouton.\r\n"
                + "Il lit seulement le titre, la position et la taille des fenêtres, et les déplace. Il ne lit ni les cartes, ni les mises, ni les pseudos, ne clique sur rien et ne donne aucun conseil de jeu. Il ne contient ni solveur ni calculateur.\r\n\r\n"
                + "Est-ce autorisé ?\r\n\r\nMerci d'avance.";
            try
            {
                Clipboard.SetText(message);
                _result.Text = "Message copié. Colle-le dans un e-mail à integrity@winamax.com, depuis l'adresse de ton compte Winamax, puis attends leur réponse.";
            }
            catch (ExternalException) { _result.Text = "Le presse-papiers est occupé : réessaie."; }
        }

        static void Open(string url)
        {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
            catch (System.ComponentModel.Win32Exception) { }
        }

        void ArrangeNow()
        {
            Rescan(true);
            if (!_arrange.Enabled) { Announce(""); return; }
            List<Found> tables = _found.Where(Chosen).ToList();
            foreach (Found found in tables) if (found.Kind != Kind.Table) _settings.Learned.Add(found.Key);
            _settings.Save();
            Outcome outcome = _arranger.Arrange(tables, _settings.Stack, _settings.Screen);
            _undo.Visible = _arranger.CanUndo;
            Announce(tables.Count == 0 ? "" : outcome.Message());
            Rescan(true);
        }

        /// <summary>Le résultat s'écrit dans la fenêtre ; si elle est réduite, une petite notification le dit.</summary>
        void Announce(string text)
        {
            _result.Text = text;
            if (WindowState != FormWindowState.Minimized) return;
            _tray.Visible = true;
            _tray.ShowBalloonTip(4000, "Range-tables", text.Length > 0 ? text : _status.Text, ToolTipIcon.None);
        }
    }

    // ── Démarrage ───────────────────────────────────────────────────────────────────────

    static class Program
    {
        public static readonly uint ArrangeMessage = Native.RegisterWindowMessage("Range-tables:ranger"), ShowMessage = Native.RegisterWindowMessage("Range-tables:montrer");

        [STAThread]
        static int Main(string[] args)
        {
            if (args.Contains("--verifier")) return Check.Run(After(args, "--rapport"));
            bool arrange = args.Contains("--ranger"), first;
            using (new Mutex(true, "Range-tables-unique", out first))
            {
                if (!first)
                {
                    // Déjà ouvert : la demande passe à la fenêtre existante.
                    IntPtr window = Native.FindWindow(null, "Range-tables");
                    if (window == IntPtr.Zero) return 0;
                    if (!arrange) Native.SetForegroundWindow(window);
                    Native.PostMessage(window, arrange ? ArrangeMessage : ShowMessage, IntPtr.Zero, IntPtr.Zero);
                    return 0;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                if (arrange) return ArrangeOnce(args);
                Application.Run(new MainForm());
                return 0;
            }
        }

        static string After(string[] args, string name) { int at = Array.IndexOf(args, name); return at >= 0 && at + 1 < args.Length ? args[at + 1] : null; }

        /// <summary>
        /// Range une fois, sans ouvrir la fenêtre, avec les derniers réglages (ou `--pile`, `--mosaique`).
        /// Le résultat s'affiche dans une notification, ou s'écrit dans un fichier pour les essais.
        /// </summary>
        static int ArrangeOnce(string[] args)
        {
            string report = After(args, "--rapport");
            Settings settings = Settings.Load();
            if (args.Contains("--pile")) settings.Stack = true;
            if (args.Contains("--mosaique")) settings.Stack = false;
            Room forbidden = Scanner.Running().FirstOrDefault(r => r.Rule == Rule.Forbidden);
            List<Found> tables = forbidden != null ? new List<Found>() : Scanner.Find(false, settings.Learned).Where(f => f.Kind == Kind.Table && (settings.IsOn(f.Room) || settings.Learned.Contains(f.Key))).ToList();
            Outcome outcome = new Arranger().Arrange(tables, settings.Stack, settings.Screen);
            string text = forbidden != null ? forbidden.Note : outcome.Message();
            if (report != null)
            {
                File.WriteAllText(report, text + "\r\n" + string.Join("\r\n", tables.Select(t => { Rectangle f = Native.Frame(t.Handle); return t.Label(true) + " -> " + f.X + "," + f.Y + " " + f.Width + "x" + f.Height; })), Encoding.UTF8);
                return tables.Count > 0 && outcome.Moved == tables.Count ? 0 : 2;
            }
            using (NotifyIcon tray = new NotifyIcon { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath), Text = "Range-tables", Visible = true })
            {
                tray.ShowBalloonTip(4000, "Range-tables", text, ToolTipIcon.None);
                DateTime end = DateTime.Now.AddSeconds(4);
                while (DateTime.Now < end) { Application.DoEvents(); Thread.Sleep(50); }
            }
            return 0;
        }
    }

    // ── Contrôle automatique : Range-tables.exe --verifier --rapport fichier.txt ────────

    static class Check
    {
        /// <summary>Vérifie le calcul des rangements, la reconnaissance des rooms et celle des tables. Sortie 0 si tout est bon.</summary>
        public static int Run(string report)
        {
            List<string> problems = new List<string>();
            Rectangle[] areas = { new Rectangle(0, 0, 1920, 1040), new Rectangle(1920, -200, 2560, 1400), new Rectangle(0, 0, 1080, 1880), new Rectangle(0, 0, 1366, 728) };
            double[] shapes = { 1.2, 1.3656, 1.45, 1.6, 0.7 };
            int layouts = 0;
            foreach (Rectangle area in areas)
                foreach (double shape in shapes)
                    for (int n = 1; n <= 24; n++, layouts++)
                        Arrangement(problems, area, shape, n);

            List<Monitor> two = new List<Monitor> { new Monitor { Work = areas[0], Scale = 1 }, new Monitor { Work = areas[1], Scale = 1.5 } };
            for (int n = 1; n <= 24; n++)
                if (Tiling.Share(two, 1.45, n, 2).Sum() != n) problems.Add(n + " tables mal partagées entre deux écrans");

            foreach (string[] room in new[]
            {
                new[] { @"C:\Program Files (x86)\PokerStars.FR\PokerStars.exe", "pokerstars" },
                new[] { @"C:\Users\x\AppData\Local\Programs\winamax\Winamax.exe", "winamax" },
                new[] { @"C:\Program Files (x86)\PMU PLAY 100% Poker\casino.exe", "pmu" },
                new[] { @"C:\Users\x\AppData\Roaming\npm\npmupdate.exe", null },
                new[] { @"C:\Users\x\AppData\Local\Programs\pokboost\Pokboost.exe", null },
                new[] { @"C:\GGPoker\bin\GGnet.exe", "ggpoker" },
            })
            {
                Room found = Room.Of(room[0]);
                string id = found == null ? null : found.Id;
                if (id != room[1]) problems.Add(room[0] + " : reconnu comme " + (id ?? "rien") + " au lieu de " + (room[1] ?? "rien"));
            }

            foreach (string[] title in new[]
            {
                new[] { "PokerStars Lobby", "Other" },
                new[] { "Halley II - No Limit Hold'em €0.01/€0.02 EUR - Logged In as Joueur", "Table" },
                new[] { "€5 NL Hold'em [Turbo] - Tournament 345 Table 12 - Blinds 100/200", "Table" },
                new[] { "Tournament 345 Lobby", "Other" },
                new[] { "Table 14 - NLHE 0,05 €/0,10 €", "Table" },
                new[] { "Caisse", "Other" },
                new[] { "Playground", "Maybe" },
            })
            {
                string kind = Scanner.Judge(title[0], "", true, false).ToString();
                if (kind != title[1]) problems.Add("« " + title[0] + " » jugé " + kind + " au lieu de " + title[1]);
            }

            string text = problems.Count == 0 ? "Tout est bon : " + layouts + " rangements vérifiés." : string.Join("\r\n", problems);
            if (report != null) File.WriteAllText(report, text, Encoding.UTF8);
            return problems.Count == 0 ? 0 : 1;
        }

        static void Arrangement(List<string> problems, Rectangle area, double shape, int n)
        {
            string where = area.Width + " × " + area.Height + ", " + n + " tables de forme " + shape.ToString(CultureInfo.InvariantCulture);
            double[] aspects = Enumerable.Repeat(shape, n).ToArray();
            int columns, rows;
            Rectangle[] cells = Tiling.Grid(area, aspects, 2, out columns, out rows);
            Inside(problems, where, area, cells);
            if (columns * rows < n) problems.Add(where + " : grille trop petite");
            for (int i = 0; i < n; i++)
                for (int j = i + 1; j < n; j++)
                    if (cells[i].IntersectsWith(cells[j])) problems.Add(where + " : les tables " + (i + 1) + " et " + (j + 1) + " se chevauchent");
            // Aucune autre grille ne donnerait des tables plus larges.
            for (int c = 1; c <= n; c++)
            {
                int r = (n + c - 1) / c;
                double w = Math.Min((area.Width - 2 * (c + 1)) / (double)c, (area.Height - 2 * (r + 1)) / (double)r * shape);
                if (w > cells[0].Width + 2) problems.Add(where + " : " + c + " colonnes donneraient " + (int)w + " au lieu de " + cells[0].Width);
            }
            Inside(problems, where + ", en pile", area, Tiling.Stack(area, aspects, 30));
            if (!Tiling.Assign(cells, cells).SequenceEqual(Enumerable.Range(0, n))) problems.Add(where + " : une table déjà à sa place a bougé");
            if (Tiling.Assign(cells.Reverse().ToArray(), cells).Distinct().Count() != n) problems.Add(where + " : deux tables dans la même case");
        }

        static void Inside(List<string> problems, string where, Rectangle area, Rectangle[] cells)
        {
            for (int i = 0; i < cells.Length; i++)
                if (!area.Contains(cells[i])) problems.Add(where + " : la table " + (i + 1) + " sort de l'écran");
        }
    }

    // ── Appels à Windows ────────────────────────────────────────────────────────────────

    static class Native
    {
        public const int WM_HOTKEY = 0x0312, GWL_EXSTYLE = -20, WS_EX_TOOLWINDOW = 0x80;
        public const int SW_SHOWMINIMIZED = 2, SW_SHOWMAXIMIZED = 3, SW_SHOWNOACTIVATE = 4;
        public const uint SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, MOD_ALT = 1, MOD_CONTROL = 2, MOD_NOREPEAT = 0x4000;

        public delegate bool EnumProc(IntPtr window, IntPtr data);
        public delegate bool MonitorProc(IntPtr monitor, IntPtr dc, ref RECT rect, IntPtr data);

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT { public int X, Y; }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left, Top, Right, Bottom;
            public Rectangle ToRectangle() { return Rectangle.FromLTRB(Left, Top, Right, Bottom); }
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct WINDOWPLACEMENT { public int length, flags, showCmd; public POINT minPosition, maxPosition; public RECT normalPosition; }

        [StructLayout(LayoutKind.Sequential)]
        public struct MONITORINFO { public int cbSize; public RECT rcMonitor, rcWork; public uint dwFlags; }

        [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback, IntPtr data);
        [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr window);
        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr window);
        [DllImport("user32.dll")] public static extern bool IsHungAppWindow(IntPtr window);
        [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] public static extern int GetWindowLong(IntPtr window, int index);
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr window, StringBuilder text, int size);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr window, StringBuilder text, int size);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out RECT rect);
        [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
        [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr window, ref WINDOWPLACEMENT placement);
        [DllImport("user32.dll")] public static extern bool SetWindowPlacement(IntPtr window, ref WINDOWPLACEMENT placement);
        [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
        [DllImport("user32.dll")] public static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonitorProc callback, IntPtr data);
        [DllImport("user32.dll", EntryPoint = "GetMonitorInfoW")] public static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);
        [DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint x, out uint y);
        [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
        [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr window, int id);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "RegisterWindowMessageW")] public static extern uint RegisterWindowMessage(string name);
        [DllImport("user32.dll", EntryPoint = "PostMessageW")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "FindWindowW")] public static extern IntPtr FindWindow(string className, string title);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out RECT value, int size);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);
        [DllImport("uxtheme.dll", CharSet = CharSet.Unicode)] public static extern int SetWindowTheme(IntPtr window, string theme, string ids);
        [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, uint process);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr process, int flags, StringBuilder file, ref int size);

        public static string Text(IntPtr window)
        {
            StringBuilder text = new StringBuilder(512);
            GetWindowTextW(window, text, text.Capacity);
            return text.ToString().Trim();
        }

        public static string ClassName(IntPtr window)
        {
            StringBuilder text = new StringBuilder(256);
            GetClassNameW(window, text, text.Capacity);
            return text.ToString();
        }

        /// <summary>Fenêtre cachée par Windows (autre bureau virtuel, application en veille).</summary>
        public static bool Cloaked(IntPtr window)
        {
            int cloaked;
            return DwmGetWindowAttribute(window, 14, out cloaked, 4) == 0 && cloaked != 0;
        }

        /// <summary>Chemin du programme, rien d'autre : Windows ne donne même pas le droit de lire sa mémoire.</summary>
        public static string ProcessFile(uint process)
        {
            IntPtr handle = OpenProcess(0x1000, false, process); // PROCESS_QUERY_LIMITED_INFORMATION
            if (handle == IntPtr.Zero) return "";
            try
            {
                StringBuilder file = new StringBuilder(1024);
                int size = file.Capacity;
                return QueryFullProcessImageNameW(handle, 0, file, ref size) ? file.ToString() : "";
            }
            finally { CloseHandle(handle); }
        }

        /// <summary>Place réelle, bordures invisibles comprises.</summary>
        public static Rectangle Outer(IntPtr window)
        {
            RECT rect;
            GetWindowRect(window, out rect);
            return rect.ToRectangle();
        }

        /// <summary>Ce qu'on voit à l'écran : Windows 10 et 11 ajoutent autour des fenêtres une bordure invisible de quelques pixels.</summary>
        public static Rectangle Frame(IntPtr window)
        {
            RECT rect;
            return DwmGetWindowAttribute(window, 9, out rect, Marshal.SizeOf(typeof(RECT))) == 0 && rect.Right > rect.Left ? rect.ToRectangle() : Outer(window);
        }

        public static WINDOWPLACEMENT Placement(IntPtr window)
        {
            WINDOWPLACEMENT placement = new WINDOWPLACEMENT();
            placement.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT));
            GetWindowPlacement(window, ref placement);
            return placement;
        }

        public static Rectangle Normal(IntPtr window) { return Placement(window).normalPosition.ToRectangle(); }

        /// <summary>Réduite ou agrandie, la fenêtre reprend sa taille normale, sans passer devant ni prendre la main.</summary>
        public static void Restore(IntPtr window)
        {
            if (!IsIconic(window) && !IsZoomed(window)) return;
            WINDOWPLACEMENT placement = Placement(window);
            placement.showCmd = SW_SHOWNOACTIVATE;
            SetWindowPlacement(window, ref placement);
        }

        /// <summary>Pose la partie visible de la fenêtre exactement sur `target`, sans la passer devant ni lui donner la main.</summary>
        public static bool MoveFrame(IntPtr window, Rectangle target)
        {
            Rectangle outer = Outer(window), frame = Frame(window);
            return SetWindowPos(window, IntPtr.Zero, target.X - (frame.X - outer.X), target.Y - (frame.Y - outer.Y),
                target.Width + outer.Width - frame.Width, target.Height + outer.Height - frame.Height, SWP_NOZORDER | SWP_NOACTIVATE);
        }
    }
}
