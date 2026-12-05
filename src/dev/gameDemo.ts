// Dev page: a small game written for GameView, run by the real run session in this page (InlineFormHost: the form is drawn here, not in
// a window of its own). Open http://localhost:1420/dev/game.html while `npm run dev` is running. Arrow keys move, a click drops a star.
// Sfx1, a SoundFX, plays a start jingle, then the arcade song on a loop, and the sounds: a blip for each rock dodged, a coin for a star, an explosion at the end.
import { VBRuntimeError } from '../lang/errors';
import { newControl, newForm, newProject } from '../model/controls';
import { InlineFormHost } from '../run/inlineFormHost';
import { RunSession } from '../run/session';
import '../ui98/theme.css';
import '../controls/controls.css';

const CODE = `Option Explicit
Dim Player As Sprite, Score As Long, Over As Boolean, Spawn As Single

Private Sub Form_Load()
    Randomize
    Game1.ScreenWidth = 640: Game1.ScreenHeight = 480
    Set Player = Game1.AddSprite("player", "🚀", 320, 430)
    Player.Angle = -45
    Game1.AddSprite "ground", "rect:640x16:#335533", 320, 472
    Sfx1.PlayNotes "T180 L16 O5 CEG>C8", 60   ' a start jingle
End Sub

Private Sub Game1_Tick(ByVal DeltaTime As Single)
    Dim s As Sprite
    If Not Over Then
        Player.VX = 0
        If Game1.KeyDown(vbKeyLeft) Then Player.VX = -300
        If Game1.KeyDown(vbKeyRight) Then Player.VX = 300
        If Player.Left < 0 Then Player.Left = 0
        If Player.Right > 640 Then Player.Right = 640
        Spawn = Spawn - DeltaTime
        If Spawn <= 0 Then
            Spawn = 0.6 - Game1.Time / 100
            Set s = Game1.AddSprite("rock", "circle:" & (10 + Int(Rnd * 14)) & ":" & RGB(120 + Rnd * 80, 100, 90), Rnd * 640, -20)
            s.VY = 120 + Game1.Time * 6: s.Spin = Rnd * 200 - 100
        End If
        For Each s In Game1.Sprites("rock")
            If s.Top > 470 Then s.Remove: Score = Score + 1: Sfx1.Play "dodge", 40
        Next
    End If
    Game1.DrawText 10, 8, "Score: " & Score, "white", 20
    Game1.DrawText 10, 32, "FPS " & Game1.FPS & "  sprites " & Game1.SpriteCount, "#8888aa", 12
    If Over Then Game1.DrawText 210, 200, "GAME OVER", "#ff5050", 48
End Sub

Private Sub Game1_Collision(ByVal A As Object, ByVal B As Object)
    If A = "player" And B = "rock" And Not Over Then
        Over = True: Player.Text = "💥": Player.Angle = 0
        Sfx1.Play "boom"
        Sfx1.Stop "music": Sfx1.Play "gameover"
    End If
End Sub

Private Sub Sfx1_Done(ByVal Name As String)
    Debug.Print "done: " & Name
    If Name = "music" And Not Over Then Sfx1.PlayNotes "song:arcade", 25, True   ' after the jingle: music on a loop
End Sub

Private Sub Game1_MouseDown(Button As Integer, Shift As Integer, X As Single, Y As Single)
    Dim st As Sprite
    Set st = Game1.AddSprite("star", "⭐", X, Y)
    st.Spin = 360: st.VY = -40
    st.Layer = 5
    Sfx1.Play "star", , (X - 320) / 320   ' panned to where the star is
End Sub

`;

const p = newProject();
p.forms = [newForm('Form1', CODE)];
p.forms[0].props.Width = 9900; p.forms[0].props.Height = 7800;
p.startupForm = 'Form1';
const c = newControl(p.forms[0], 'GameView', { left: 0, top: 0, width: 9660, height: 7200 }, null);
c.name = 'Game1';
p.forms[0].controls.push(c);
const sfx = newControl(p.forms[0], 'SoundFX', { left: 0, top: 0 }, null);
sfx.name = 'Sfx1';
sfx.props.Sounds = ['dodge|blip:pitch=0.8,length=0.05', 'star|coin', 'boom|explosion:length=1.2'];
p.forms[0].controls.push(sfx);
const root = document.getElementById('game')!;
root.style.padding = '12px';
const session = new RunSession(p, new InlineFormHost(root), {
  debugPrint: t => console.log(t), onBreak: async () => 'end', onEnded: () => {},
  readFile: async () => { throw new VBRuntimeError(53); }, appPath: '/app',
}, 'ide');
void session.start();
(window as unknown as Record<string, unknown>).gameSession = session;
