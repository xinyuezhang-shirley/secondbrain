import Foundation

@main struct SecondBrainClientTests {
 static func main() throws {
  let fm=FileManager.default,root=fm.temporaryDirectory.appendingPathComponent("second-brain-swift-"+UUID().uuidString)
  try fm.createDirectory(at:root.appendingPathComponent("Personal System/Context"),withIntermediateDirectories:true)
  defer { try? fm.removeItem(at:root) }
  let fixture = #"""
  {"schema_version":1,"generated_at":"2026-12-17T20:00:00Z","paused":false,"goals":[{"id":"goal-finance","title":"Finance","year":2027,"sensitive":false,"months":[{"month":1,"objective":"Understand paycheck","exercises":["Annotate one sample paycheck"],"deliverable":"A money map"}]},{"id":"goal-private","title":"PRIVATE","sensitive":true}],"what_next":[{"id":"act-draw","title":"Draw a leaf","minutes":15,"mode":"make","related_goals":[],"status":"accepted"},{"id":"act-private","title":"PRIVATE","minutes":5,"sensitive":true}],"interests":[{"statement":"Likes drawing","sensitive":false}],"diary":"PRIVATE"}
  """#
  let object = try JSONSerialization.jsonObject(with: Data(fixture.utf8)) as! [String: Any]
  let bytes=try JSONSerialization.data(withJSONObject:object)
  let context=root.appendingPathComponent("Personal System/Context/context.json");try bytes.write(to:context)
  let client=SecondBrainClient(vault:{root}),now=SecondBrainClient.parseDate("2026-12-17T20:00:00Z")!
  let snapshot=client.refresh(now:now)!
  assert(snapshot.goals.count==1 && snapshot.activities.count==1)
  assert(snapshot.goals[0].objective=="Upcoming: Understand paycheck")
  assert(!client.contextText()!.contains("PRIVATE"))
  assert(client.choices(minutes:5,mode:"make").isEmpty)
  assert(snapshot.goals[0].steps.count==1 && !snapshot.goals[0].steps[0].done)
  assert(snapshot.goals[0].nextStep=="Annotate one sample paycheck")
  try client.completeMilestone(goal:snapshot.goals[0],key:snapshot.goals[0].steps[0].key)
  try client.nextStep(goal:snapshot.goals[0].id,text:"Write down one paycheck question")
  let unchanged=try Data(contentsOf:context);assert(unchanged==bytes)
  let action=snapshot.activities[0]
  let event=try client.record(activity:action,outcome:"completed",now:now)
  let original=try Data(contentsOf:event)
  let retry = try client.record(activity:action,outcome:"completed",now:now);assert(retry==event)
  let afterEvent = try Data(contentsOf:event);assert(afterEvent==original)
  let afterContext = try Data(contentsOf:context);assert(afterContext==bytes)
  let payload=try JSONSerialization.jsonObject(with:original) as! [String:Any]
  assert(payload["app"] as? String == "restie-deskpet")
  assert(payload["type"] as? String == "activity.completed")
  assert((payload["id"] as! String).range(of:"^[0-7][0-9A-HJKMNP-TV-Z]{25}$",options:.regularExpression) != nil)
  assert(client.choices(minutes:30,mode:"make").isEmpty)
  try Data("{".utf8).write(to:context);assert(client.refresh() != nil && client.cached)
  var future=object;future["schema_version"]=2
  do { _=try SecondBrainClient.decode(JSONSerialization.data(withJSONObject:future));fatalError("Accepted unknown schema") }catch{}
  var paused=object;paused["paused"]=true
  let pausedSnapshot = try SecondBrainClient.decode(JSONSerialization.data(withJSONObject:paused));assert(pausedSnapshot.activities.isEmpty)
  try bytes.write(to:context)
  try Data("tampered".utf8).write(to:event)
  do { _=try client.record(activity:action,outcome:"completed",now:now);fatalError("Overwrote an immutable event") }catch{}
  let retained=try String(contentsOf:event);assert(retained=="tampered")
  let ids=Set((0..<1000).map{_ in SecondBrainClient.ulid(now:now)});assert(ids.count==1000)
  // Canonical snapshot survives event creation; only this app's write-once file was created.
  print("Swift shared-brain checks passed: privacy, schema, cached reads, pause, filtering, immutable publication and ULIDs.")
 }
}
