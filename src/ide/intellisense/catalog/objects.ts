// The IntelliSense catalogue of objects: the members of Collection, Dictionary, FileSystemObject, ADO, the Data control's DAO
// recordset, Err, App, Screen and the rest, each with a one-line explanation. A member list equals what the run time
// implements (the tests compare it with the member name lists the run-time files export).
//
// Each member is one line of a block: `p` a property, `m` a method; then the name, its arguments in `ps` form (see types.ts) in
// parentheses, ` > Type` for what it gives back (an object type of this catalogue, or a plain type), then `: explanation`.

import { ps, type Entry } from './types';
import { STATEMENTS } from './statements';

export interface ObjectType {
  name: string;
  info: string;
  members: Entry[];
  /** The member `x(...)` and `x!name` mean (`Item` of a Collection). */
  defaultMember?: string;
}

const LINE = /^([pm]) (\w+)(?:\((.*?)\))?(?: > ([\w.]+))?: (.+)$/;

/** Parses a block of member lines (see the top of this file). */
function members(text: string): Entry[] {
  return text.trim().split('\n').map(line => {
    const m = LINE.exec(line.trim());
    if (!m) throw new Error(`Bad catalogue line: ${line}`);
    const [, kind, name, sig, returns, info] = m;
    const e: Entry = { name, kind: kind === 'p' ? 'property' : 'method', info };
    if (sig !== undefined) e.signature = ps(sig);
    if (returns) e.returns = returns;
    return e;
  });
}

const type = (name: string, info: string, text: string, defaultMember?: string): ObjectType =>
  ({ name, info, members: members(text), ...(defaultMember ? { defaultMember } : {}) });

/** The drawing statements Printer takes, as the entries of the Print, PSet, Line, Circle and Scale statements. */
const drawing = (...names: string[]): Entry[] => names.map(n => ({ ...STATEMENTS.find(e => e.name === n)!, kind: 'method' as const }));

const COLLECTION = type('Collection', 'An ordered list of items, each with an optional key.', `
m Add(Item, [Key:String], [Before], [After]): Adds an item, with a key if you give one, at the end or before or after another.
m Remove(Index): Removes the item at that position (starting at 1) or with that key.
m Item(Index): Gives back the item at that position (starting at 1) or with that key.
p Count > Long: The number of items in the collection.
`, 'Item');

const DICTIONARY = type('Dictionary', 'A list of items found by key; the keys are unique.', `
m Add(Key, Item): Adds an item under a key; using a key twice is an error.
m Exists(Key) > Boolean: True when the key is in the dictionary.
m Item(Key): Gives back the item of a key; assign to it to change the item or add the key.
p Key(Key): Changes a key: d.Key("old") = "new".
p Count > Long: The number of items in the dictionary.
p CompareMode > Long: How keys of text are compared: 0 exactly, 1 ignoring upper and lower case.
m Keys > Variant: Gives back an array of all the keys.
m Items > Variant: Gives back an array of all the items.
m Remove(Key): Removes the key and its item; a key that is not there is an error.
m RemoveAll: Removes every key and item.
`, 'Item');

const FILE_SYSTEM_OBJECT = type('FileSystemObject', 'Works with drives, folders, files and text files.', `
m FileExists(FileSpec:String) > Boolean: True when the file exists.
m FolderExists(FolderSpec:String) > Boolean: True when the folder exists.
m GetFile(FilePath:String) > File: Gives back the File object of a file.
m GetFolder(FolderPath:String) > Folder: Gives back the Folder object of a folder.
m CreateTextFile(FileName:String, [Overwrite:Boolean=True], [Unicode:Boolean=False]) > TextStream: Makes a text file and opens it for writing.
m OpenTextFile(FileName:String, [IOMode=ForReading@scripting-iomode], [Create:Boolean=False], [Format]) > TextStream: Opens a text file for reading, writing or appending.
m DeleteFile(FileSpec:String, [Force:Boolean=False]): Deletes a file; a wildcard is not accepted.
m DeleteFolder(FolderSpec:String, [Force:Boolean=False]): Deletes a folder with everything in it.
m CreateFolder(FolderSpec:String) > Folder: Makes a new folder.
m CopyFile(Source:String, Destination:String, [OverWriteFiles:Boolean=True]): Copies a file, or the files a wildcard names.
m MoveFile(Source:String, Destination:String): Moves or renames a file, or the files a wildcard names.
m GetParentFolderName(Path:String) > String: Gives back the folder part of a path.
m GetFileName(Path:String) > String: Gives back the last part of a path: the file name.
m GetBaseName(Path:String) > String: Gives back the file name without its extension.
m GetExtensionName(Path:String) > String: Gives back the extension of the file name, without the dot.
m BuildPath(Path:String, Name:String) > String: Joins a folder path and a name with the right separator.
m GetAbsolutePathName(Path:String) > String: Gives back the full path of a relative path.
m GetTempName > String: Gives back a random name for a temporary file.
`);

const FILE = type('File', 'A file: its name, size, dates and attributes.', `
p Name > String: The name of the file.
p Path > String: The full path of the file.
p ParentFolder > Folder: The folder the file is in.
p DateLastModified > Date: When the file was last changed.
p DateCreated > Date: When the file was made.
p DateLastAccessed > Date: When the file was last opened.
p Attributes > Long: The attributes: 1 read-only, 2 hidden, 32 archive.
p Size > Long: The size of the file in bytes.
p ShortName > String: The name of the file.
p ShortPath > String: The path of the file.
p Type > String: A short description of the kind of file, such as "TXT File".
m Delete([Force:Boolean=False]): Deletes the file; Force also deletes a read-only file.
m Copy(Destination:String, [OverWriteFiles:Boolean=True]): Copies the file.
m Move(Destination:String): Moves or renames the file.
m OpenAsTextStream([IOMode=ForReading@scripting-iomode], [Format]) > TextStream: Opens the file as a text stream.
`, 'Path');

const FOLDER = type('Folder', 'A folder: its name, files, subfolders and size.', `
p Name > String: The name of the folder.
p Path > String: The full path of the folder.
p ParentFolder > Folder: The folder this folder is in.
p DateLastModified > Date: When the folder was last changed.
p DateCreated > Date: When the folder was made.
p DateLastAccessed > Date: When the folder was last opened.
p Attributes > Long: The attributes: 1 read-only, 2 hidden, 16 directory.
p Size > Long: The size in bytes of everything in the folder and its subfolders.
p ShortName > String: The name of the folder.
p ShortPath > String: The path of the folder.
p Type > String: A short description of the kind of item: "File Folder".
p Files > Files: The files in the folder.
p SubFolders > Folders: The folders in the folder.
p IsRootFolder > Boolean: True when this is the top folder of a drive.
m Delete([Force:Boolean=False]): Deletes the folder with everything in it.
m CreateTextFile(FileName:String, [Overwrite:Boolean=True], [Unicode:Boolean=False]) > TextStream: Makes a text file in the folder and opens it.
`, 'Path');

const FILES = type('Files', 'The files of a folder; use For Each to go through them.', `
p Count > Long: The number of files.
m Item(Name:String) > File: Gives back the file with this name.
`, 'Item');

const FOLDERS = type('Folders', 'The subfolders of a folder; use For Each to go through them.', `
p Count > Long: The number of folders.
m Item(Name:String) > Folder: Gives back the folder with this name.
`, 'Item');

const TEXT_STREAM = type('TextStream', 'A text file opened for reading or for writing.', `
p AtEndOfStream > Boolean: True when everything has been read.
p AtEndOfLine > Boolean: True when the next thing to read is the end of a line.
p Line > Long: The number of the current line, starting at 1.
p Column > Long: The number of the current column, starting at 1.
m ReadLine > String: Reads one line, without its line end.
m SkipLine: Skips one line.
m ReadAll > String: Reads the rest of the file.
m Read(Characters:Long) > String: Reads that many characters.
m Skip(Characters:Long): Skips that many characters.
m Write(Text:String): Writes text without a line end.
m WriteLine([Text:String]): Writes text and a line end.
m WriteBlankLines(Lines:Long): Writes that many empty lines.
m Close: Closes the file.
`);

const CONNECTION = type('Connection', 'An ADO connection to a database.', `
p ConnectionString > String: How to find the database; the Data Source is the file.
p State > Long: 0 when the connection is closed, 1 when it is open.
p Version > String: The version of ADO.
p Errors: The errors the provider reported (empty here: they become run-time errors).
p Provider > String: The name of the provider.
p CommandTimeout > Long: How many seconds to wait for a command.
p ConnectionTimeout > Long: How many seconds to wait for the connection to open.
p CursorLocation > Long: Where recordsets keep their cursor: 2 on the server, 3 on the client.
p Mode > Long: What the connection may do: read, write or both.
p DefaultDatabase > String: The database to use when none is named.
m Open([ConnectionString:String], [UserID:String], [Password:String], [Options:Long]): Opens the connection.
m Close: Closes the connection.
m Execute(CommandText:String, [RecordsAffected], [Options:Long@ado]) > Recordset: Runs a command; a query gives back its records.
m BeginTrans > Long: Starts a transaction and gives back its level.
m CommitTrans: Saves the changes of the transaction.
m RollbackTrans: Throws away the changes of the transaction.
`);

const RECORDSET = type('Recordset', 'An ADO recordset: the records of a table or a query.', `
p BOF > Boolean: True when the position is before the first record.
p EOF > Boolean: True when the position is after the last record.
p RecordCount > Long: The number of records.
p AbsolutePosition > Long: The number of the current record, starting at 1.
p Bookmark: A mark of the current record; set it to come back to the record.
p EditMode > Long: Whether the current record is being edited or is new.
p Fields > Fields: The fields (columns) of the current record.
p Source > String: The table or query the records come from.
p State > Long: 0 when the recordset is closed, 1 when it is open.
p ActiveConnection > Connection: The connection the recordset uses.
p CursorType > Long: How the recordset can be moved through.
p LockType > Long: How records are locked while they are changed.
p CursorLocation > Long: Where the cursor lives: 2 on the server, 3 on the client.
p MaxRecords > Long: The most records to fetch; 0 means all.
p Filter: Shows only the records that match a condition; 0 shows all.
p Sort > String: Orders the records, such as "Name ASC".
m MoveFirst: Goes to the first record.
m MoveLast: Goes to the last record.
m MoveNext: Goes to the next record.
m MovePrevious: Goes to the previous record.
m Move(NumRecords:Long, [Start]): Moves that many records from the current one.
m AddNew([FieldList], [Values]): Starts a new record; use Update to save it.
m Update([Fields], [Values]): Saves the changes to the current record.
m CancelUpdate: Throws away the changes to the current record.
m Delete: Deletes the current record.
m Requery: Runs the query again and refreshes the records.
m Close: Closes the recordset.
m Find(Criteria:String, [SkipRecords:Long], [SearchDirection:Long], [Start]): Moves to the next record that matches.
m GetRows([Rows:Long]) > Variant: Gives back records as a two-dimensional array.
m Open([Source], [ActiveConnection], [CursorType:Long@ado], [LockType:Long@ado], [Options:Long@ado]): Opens the recordset.
m Clone([LockType:Long]) > Recordset: Gives back a copy with its own position.
m Supports(CursorOptions:Long@ado) > Boolean: True when the recordset can do what the option names.
`, 'Fields');

const DAO_RECORDSET = type('DAORecordset', 'The records of the Data control (DAO).', `
p BOF > Boolean: True when the position is before the first record.
p EOF > Boolean: True when the position is after the last record.
p RecordCount > Long: The number of records.
p AbsolutePosition > Long: The number of the current record, starting at 0.
p Bookmark: A mark of the current record; set it to come back to the record.
p LastModified: A mark of the record that was last added or changed.
p EditMode > Long: 0 not editing, 1 editing a record, 2 adding a new record.
p NoMatch > Boolean: True when the last Find did not find a record.
p Fields > Fields: The fields (columns) of the current record.
p Name > String: The table or query the records come from.
p Updatable > Boolean: True when the records can be changed.
p Type > Long: The kind of recordset: table, dynaset or snapshot.
p PercentPosition > Single: How far through the records the position is, in percent.
m MoveFirst: Goes to the first record.
m MoveLast: Goes to the last record.
m MoveNext: Goes to the next record.
m MovePrevious: Goes to the previous record.
m Move(Rows:Long, [StartBookmark]): Moves that many records from the current one.
m AddNew: Starts a new record; use Update to save it.
m Edit: Lets you change the current record; use Update to save it.
m Update: Saves the changes to the current record.
m CancelUpdate: Throws away the changes to the current record.
m Delete: Deletes the current record.
m Requery: Runs the query again and refreshes the records.
m Close: Closes the recordset.
m FindFirst(Criteria:String): Finds the first record that matches; check NoMatch.
m FindLast(Criteria:String): Finds the last record that matches; check NoMatch.
m FindNext(Criteria:String): Finds the next record that matches; check NoMatch.
m FindPrevious(Criteria:String): Finds the previous record that matches; check NoMatch.
m GetRows([NumRows:Long]) > Variant: Gives back records as a two-dimensional array.
`, 'Fields');

const DATABASE = type('Database', 'The database of a Data control (DAO).', `
p Name > String: The path of the database file.
p RecordsAffected > Long: How many records the last Execute changed.
p Connect > String: The connection string; empty here.
p Updatable > Boolean: True when the database can be changed.
p Version > String: The database engine and its version.
m Execute(Query:String, [Options]): Runs an action query such as INSERT, UPDATE or DELETE.
m OpenRecordset(Name:String, [Type:Long], [Options], [LockEdits]) > DAORecordset: Opens the records of a table or query.
m Close: Closes the database.
`);

const COMMAND = type('Command', 'An ADO command: SQL text with ? places filled from Parameters.', `
p ActiveConnection > Connection: The connection the command runs on.
p State > Long: 0 when nothing is running.
p Parameters > Parameters: The values that fill the ? places, in order.
p CommandText > String: The SQL, table name or stored procedure to run.
p CommandType > Long: What CommandText is: 1 SQL text, 2 a table, 4 a stored procedure.
p CommandTimeout > Long: How many seconds to wait for the command.
p Prepared > Boolean: Whether to prepare the command before running it.
p Name > String: The name of the command.
m Execute([RecordsAffected], [Parameters], [Options:Long@ado]) > Recordset: Runs the command; a query gives back its records.
m CreateParameter([Name:String], [Type:Long], [Direction:Long], [Size:Long], [Value]) > Parameter: Makes a parameter; add it with Parameters.Append.
m Cancel: Stops a command that is running.
`);

const PARAMETER = type('Parameter', 'One value for a ? place of an ADO command.', `
p Name > String: The name of the parameter.
p Type > Long: The data type of the value.
p Direction > Long: Whether the value goes in, comes out, or both.
p Size > Long: The size of the value.
p Value: The value to use.
p Precision > Long: The number of digits of a number.
p NumericScale > Long: The number of digits after the decimal point.
p Attributes > Long: Extra settings of the parameter.
`, 'Value');

const PARAMETERS = type('Parameters', 'The parameters of an ADO command.', `
p Count > Long: The number of parameters.
m Item(Index) > Parameter: Gives back a parameter by position (from 0) or name.
m Append(Object:Parameter): Adds a parameter to the command.
m Delete(Index): Removes a parameter.
m Refresh: Does nothing here; the parameters are the ones you added.
`, 'Item');

const FIELD = type('Field', 'One field (column) of a record.', `
p Value: The value of the field in the current record.
p Name > String: The name of the field.
p Type > Long: The data type of the field.
p Size > Long: The size of the field.
p DefinedSize > Long: The size the field was defined with.
p ActualSize > Long: The size of the value in the current record.
p OriginalValue: The value the field had before it was changed.
p UnderlyingValue: The value the field has in the database now.
p OrdinalPosition > Long: The number of the field in the record.
p SourceField > String: The column of the table the field comes from.
p SourceTable > String: The table the field comes from.
p DataUpdatable > Boolean: True when the field can be changed.
`, 'Value');

const FIELDS = type('Fields', 'The fields (columns) of a recordset.', `
p Count > Long: The number of fields.
m Item(Index) > Field: Gives back a field by position (from 0) or name.
m Refresh: Does nothing here.
m Append(Name:String, Type:Long, [DefinedSize:Long], [Attrib]): Adds a field to a recordset you build in code.
`, 'Item');

const ERR_OBJECT = type('ErrObject', 'Describes the last run-time error.', `
p Number > Long: The number of the error; 0 when there is none.
p Description > String: The text that explains the error.
p Source > String: The program or object that raised the error.
p HelpFile > String: The help file of the error; empty here.
p HelpContext > Long: The help topic of the error; 0 here.
p LastDllError > Long: The error code of the last call to a DLL; 0 here.
m Clear: Resets all the properties of Err.
m Raise(Number:Long, [Source:String], [Description:String]): Raises an error of your own.
`, 'Number');

const APP = type('App', 'Information about the running program.', `
p Title > String: The title of the program, shown by MsgBox and in the log.
p Path > String: The folder the program is in.
p EXEName > String: The name of the program without its extension.
p PrevInstance > Boolean: True when another copy of the program is already running.
p Major > Long: The major version number.
p Minor > Long: The minor version number.
p Revision > Long: The revision number.
p Comments > String: The comments of the project's version information.
p CompanyName > String: The company in the version information.
p FileDescription > String: The file description in the version information.
p LegalCopyright > String: The copyright text in the version information.
p LegalTrademarks > String: The trademarks text in the version information.
p ProductName > String: The product name in the version information.
m LogEvent(LogBuffer:String, [EventType:Long=vbLogEventTypeInformation@log-event]): Writes a line to the program's log file.
`);

const SCREEN = type('Screen', 'The screen the program shows its forms on.', `
p Width > Long: The width of the screen, in twips.
p Height > Long: The height of the screen, in twips.
p MousePointer > Long: The shape of the mouse pointer over all of the program's forms.
p MouseIcon > Picture: The picture used when MousePointer is 99.
p ActiveForm: The form that was activated last.
p ActiveControl: The control that has the focus.
`);

const CLIPBOARD = type('Clipboard', 'The system clipboard; it holds text only.', `
m GetText([Format:Long=vbCFText@clipboard-format]) > String: Gives back the text on the clipboard.
m SetText(Str:String, [Format:Long=vbCFText@clipboard-format]): Puts text on the clipboard.
m Clear: Empties the clipboard.
m GetFormat(Format:Long@clipboard-format) > Boolean: True when the clipboard holds data in that format.
`);

const PRINTER = type('Printer', 'A printer: draw on it like a form, then send the pages with EndDoc.', `
p Font: The font used to print.
p FontName > String: The name of the font.
p FontSize > Single: The size of the font, in points.
p FontBold > Boolean: Whether the text is bold.
p FontItalic > Boolean: Whether the text is italic.
p FontUnderline > Boolean: Whether the text is underlined.
p FontStrikethru > Boolean: Whether the text is struck through.
p FontTransparent > Boolean: Whether the background shows through printed text.
p CurrentX > Single: The horizontal position where the next printing starts.
p CurrentY > Single: The vertical position where the next printing starts.
p ScaleLeft > Single: The coordinate of the left edge of the page.
p ScaleTop > Single: The coordinate of the top edge of the page.
p ScaleWidth > Single: The width of the page in the current scale.
p ScaleHeight > Single: The height of the page in the current scale.
p ScaleMode > Long: The unit of measure for positions and sizes.
p ForeColor > Long: The colour used for printing and drawing.
p DrawWidth > Long: The width of lines, in pixels.
p DrawStyle > Long: How lines look: solid, dashed, dotted.
p DrawMode > Long: How drawing combines with what is on the page.
p FillColor > Long: The colour that shapes are filled with.
p FillStyle > Long: The pattern that shapes are filled with.
p ColorMode > Long: Whether to print in colour or in black and white.
p PrintQuality > Long: The print resolution.
p Duplex > Long: Whether to print on both sides of the paper.
p PaperBin > Long: The paper tray to use.
p Zoom > Long: The percentage the output is scaled by; 0 means none.
p TrackDefault > Boolean: Whether the printer follows the system's default printer.
p RightToLeft > Boolean: Whether text goes from right to left.
p Page > Long: The number of the page being printed.
p DeviceName > String: The name of the printer.
p DriverName > String: The name of the printer driver.
p Port > String: The port the printer is connected to.
p TwipsPerPixelX > Long: How many twips are one pixel across.
p TwipsPerPixelY > Long: How many twips are one pixel down.
p hDC > Long: The device context handle; 0 here.
p Orientation > Long: 1 prints upright (portrait), 2 prints on its side (landscape).
p PaperSize > Long: The size of the paper, such as 9 for A4.
p Copies > Long: How many copies to print.
p Width > Long: The width of the paper in twips.
p Height > Long: The height of the paper in twips.
m NewPage: Ends the current page and starts a new one.
m EndDoc: Ends the document and sends it to the printer.
m KillDoc: Throws away the pages that have not been sent.
m PaintPicture(Picture, X1, Y1, [Width1], [Height1], [X2], [Y2], [Width2], [Height2], [Opcode@paint-picture]): Draws a picture on the page.
m TextWidth(Str:String) > Single: Gives back how wide the text is when printed.
m TextHeight(Str:String) > Single: Gives back how tall the text is when printed.
m ScaleX(Width:Single, [FromScale@scale-mode], [ToScale@scale-mode]) > Single: Converts a width from one unit to another.
m ScaleY(Height:Single, [FromScale@scale-mode], [ToScale@scale-mode]) > Single: Converts a height from one unit to another.
`);
// Print, PSet, Line, Circle and Scale are drawing statements: the entries are the same as the form's
PRINTER.members.push(...drawing('Print', 'PSet', 'Line', 'Circle', 'Scale'));

const PRINTERS = type('Printers', 'The printers of the system; use For Each or Printers(0).', `
p Count > Long: The number of printers.
m Item(Index) > Printer: Gives back a printer by position, starting at 0.
`, 'Item');

const FORMS = type('Forms', 'The forms of the program that are loaded.', `
p Count > Long: The number of loaded forms.
m Item(Index): Gives back a loaded form by position, starting at 0.
`, 'Item');

const CONTROLS = type('Controls', 'The controls of a form, as a collection.', `
p Count > Long: The number of controls on the form.
m Item(Index): Gives back a control by its position, starting at 0.
`, 'Item');

const DEBUG = type('Debug', 'The Immediate window: print to it and check a condition.', `
m Print([OutputList]): Writes the values to the Immediate window.
m Assert(Condition:Boolean): Stops the program when the condition is False.
`);

const PICTURE = type('Picture', 'A picture, as LoadPicture and the Picture property give it.', `
p Handle > Long: A number that identifies the picture; 0 when it is empty.
`);

const TYPES: ObjectType[] = [COLLECTION, DICTIONARY, FILE_SYSTEM_OBJECT, FILE, FOLDER, FILES, FOLDERS, TEXT_STREAM, CONNECTION, RECORDSET,
  DAO_RECORDSET, DATABASE, COMMAND, PARAMETER, PARAMETERS, FIELD, FIELDS, ERR_OBJECT, APP, SCREEN, CLIPBOARD, PRINTER, PRINTERS, FORMS, CONTROLS, DEBUG, PICTURE];

const BY_NAME = new Map<string, ObjectType>(TYPES.map(t => [t.name.toLowerCase(), t]));
// The names code uses for a type: the ProgIDs of the classes New and CreateObject make, and the library-qualified type names
const ALIASES: Record<string, string> = {
  'vba.collection': 'Collection', 'scripting.dictionary': 'Dictionary', 'scripting.filesystemobject': 'FileSystemObject',
  'scripting.file': 'File', 'scripting.folder': 'Folder', 'scripting.files': 'Files', 'scripting.folders': 'Folders', 'scripting.textstream': 'TextStream',
  'adodb.connection': 'Connection', 'adodb.recordset': 'Recordset', 'adodb.command': 'Command', 'adodb.parameter': 'Parameter',
  'adodb.parameters': 'Parameters', 'adodb.field': 'Field', 'adodb.fields': 'Fields',
};
for (const [alias, name] of Object.entries(ALIASES)) BY_NAME.set(alias, BY_NAME.get(name.toLowerCase())!);

/** The object type with this name (any case), or an alias such as `Scripting.Dictionary`; undefined for a type the catalogue lacks. */
export const objectType = (name: string): ObjectType | undefined => BY_NAME.get(name.toLowerCase());

export const allObjectTypes = (): readonly ObjectType[] => TYPES;

const GLOBALS: Record<string, string> = {
  err: 'ErrObject', app: 'App', screen: 'Screen', clipboard: 'Clipboard', printer: 'Printer', printers: 'Printers', forms: 'Forms', debug: 'Debug',
};

/** The object type of a global name the program may use without declaring it (`Err`, `App`, ...), or undefined. */
export const globalObject = (name: string): string | undefined => GLOBALS[name.toLowerCase()];
