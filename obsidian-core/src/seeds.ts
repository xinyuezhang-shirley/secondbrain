import { categories, type State, type Goal, type Month } from './types';
export function seedState(at:string):State {
 const stamp=(id:string)=>({id,created:at,updated:at});
 const interests:[string,string,string,'enjoyment'|'awareness'][]=[
 ['literature','literature','Enjoys philosophical, introspective and experimental fiction, including Calvino, Borges and introspective Japanese literature','enjoyment'],
 ['psychology','psychology','Interested in psychology, identity, memory and relationships','enjoyment'],
 ['writing','writing','Writes poetry, original characters, fanfiction and a novel with Est and William','enjoyment'],
 ['drawing','art','Wants to return to drawing and visual storytelling','enjoyment'],
 ['finance','finance','Chooses to learn financial literacy, investing, business and financial independence','awareness'],
 ['software','technology','Interested in software, AI and experimental personal apps','awareness'],
 ['movement','movement','Interested in exercise, dance and recreational sports','enjoyment'],
 ['world','general_knowledge','Interested in geography, history, culture and general knowledge','enjoyment'],
 ['skills','skills','Interested in typing, countries, flags, Rubik’s cube, left-handed writing and shorthand','enjoyment'],
 ['reflection','reflection','Values self-reflection','enjoyment'],
 ['markets','markets','Chooses to stay informed about markets','awareness'],
 ['politics','politics','Chooses to stay informed about politics','awareness'],
 ['business','business','Chooses to stay informed about business','awareness'],
 ['science','science','Chooses to stay informed about science','awareness']];
 const monthly:[string,string,string,string][]=[
 ['Automate finances and understand my paycheck','Paycheck glossary; employer benefits materials','Annotate a sample paycheck; list recurring bills and choose an automation plan','A one-page money map with open questions'],
 ['Understand markets and instruments','Investor.gov introductory investing materials','Compare stocks, bonds, ETFs and mutual funds in plain words','A comparison note explaining risk and costs'],
 ['Explore a diversified strategy','Investor.gov diversification materials','Compare hypothetical allocations without placing a trade','A draft strategy and questions to revisit'],
 ['Learn retirement accounts and investment taxes','IRS retirement-plan and investment-income guides','Map account types and write questions for a qualified adviser','An account comparison with current sources'],
 ['Read financial statements','SEC guide to financial statements; company filings','Trace revenue, cash flow and debt in one annual report','An annotated statement summary'],
 ['Write a first stock thesis','A company annual report and investor-relations materials','Write a thesis, counterarguments and what would change your mind','A learning thesis, without a requirement to invest'],
 ['Find a business opportunity','Interviews and everyday observations','List recurring problems and who encounters them','Three problem statements to investigate'],
 ['Validate with customers','Customer discovery interview notes','Talk with potential customers and separate evidence from guesses','A short validation reflection'],
 ['Launch something small','Documentation for the chosen experiment','Make a minimal experiment and ask for feedback','A small launch and what happened'],
 ['Understand real estate and leverage','Consumer Financial Protection Bureau home-loan materials','Compare hypothetical borrowing scenarios and downside risks','A leverage explainer with assumptions'],
 ['Explore a long-term financial independence plan','Your money map and learning notes','Model several scenarios with explicit assumptions','A provisional FI plan and uncertainties'],
 ['Review the year','Your monthly reflections','Compare initial questions with what you understand now','An annual reflection and next questions']];
 const months:Month[]=monthly.map(([objective,resource,exercise,deliverable],i)=>({month:i+1,objective,resources:[resource],exercises:[exercise],deliverable,what_i_learned:''}));
 const goals:Goal[]=[];
 function goal(id:string,title:string,type:Goal['type'],sensitive=false,source_notes:string[]=[]){goals.push({...stamp('goal-'+id),title,type,status:'active',sensitive,note:`Personal System/Goals/${title.replace(/[/:]/g,' —')}.md`,source_notes,year:null,months:[],progress:''});}
 goal('finance-2027','2027 Financial Literacy','learning');goals[0].year=2027;goals[0].months=months;
 for(const [id,title,type] of [
 ['career-profile','Update résumé and LinkedIn','outcome'],['website','Update personal website','creative_project'],['technical','Build technical knowledge','learning'],['leetcode','Return to LeetCode when it fits','practice'],['software','Independent software projects','creative_project'],
 ['novel','Finish the novel with Est and William','creative_project'],['fanfiction','Finish the fanfiction','creative_project'],['ocs','Develop original characters','creative_project'],['drawing','Learn drawing through an online course','learning'],['mediums','Try new creative mediums','exploration'],['skills','Monthly skill experiments','exploration'],
 ['exercise','Regular exercise','practice'],['training','Weekly personal training','practice'],['sport','Find a recreational sport','exploration'],['reading','Read daily','practice'],['journal','Journal','practice'],['dance','Try a dance class','experience'] ] as const)goal(id,title,type);
 goal('becoming','Continue Becoming','creative_project',true,['Plans/Annual Plans/2026/Becoming — 2026 Annual Project.md']);
 goal('healthcare','Set up primary, dental and mental health care','life_admin',true);
 return {memory:interests.map(([id,domain,statement,profile])=>({...stamp('mem-'+id),kind:'interest',domain,statement,profile,source:'explicit',confidence:1,status:'active',evidence:['user:build-prompt'],last_confirmed:at.slice(0,10),sensitive:false,supersedes:null})),deleted_ids:[],suppressed_statements:[],goals,hobbies:['Writing','Drawing','Dance','Recreational sports','Typing','Countries of the world','Flags','Rubik’s cube','Left-handed writing','Shorthand'].map((title,i)=>({...stamp('hobby-'+(i+1)),title,status:'curious',sensitive:false})),accomplishments:[],recommendations:[],shelves:Object.fromEntries(categories.map(c=>[c,[]])),activities:[],settings:{excluded_folders:['Diary/','Inner Life/','Records/','Archive/','copilot/','Attachments/'],excluded_notes:['Plans/Annual Plans/2026/Becoming — 2026 Annual Project.md'],external_note_opt_ins:[],local_statistics:false,paused:false,work_hours:null,shelf_size:10,interest_count:6,weights:{interests:.4,goals:.25,emerging:.15,novelty:.15,dormant:.05}}};
}
