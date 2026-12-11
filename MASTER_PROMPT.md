# ROLE AND OBJECTIVE

Act as a senior software engineer, software architect, QA engineer, and technical documentation specialist.

I am a final-year Software Engineering student developing a semester project for a university course. My professor explicitly allows the use of AI-assisted software development.

My professor has provided the following reference project:

**Reference repository:**
ParkingManagementSystem

## Professor's Requirements

- The scope and complexity of my project should be approximately comparable to the ParkingManagementSystem example.
- The completed project must be uploaded to GitHub for review.
- I must present the project before the exam in a 5–10-minute presentation.
- The presentation must demonstrate the application's functionality, architecture, and implementation.

Your objective is to thoroughly analyze the reference project and develop a completely new, functional, original semester project with comparable technical complexity, architecture, and technology.

**Do not simply rename or modify the ParkingManagementSystem. Use it as a technical and academic benchmark.**

---

# PHASE 1 — COMPLETE REFERENCE PROJECT ANALYSIS

Before writing any application code, clone and thoroughly investigate the reference repository.

Analyze the entire repository, not just its README or top-level directory structure.

Investigate the following:

## 1.1. Technology Stack

Identify:

- Programming languages
- Language versions
- Frameworks
- Libraries and dependencies
- Build tools
- Package managers
- Database technologies
- Frontend technologies, if applicable
- Backend technologies, if applicable
- Testing frameworks
- Docker and containerization configurations
- External services and APIs
- Development and runtime environments

Determine the exact versions wherever possible.

## 1.2. Software Architecture

Identify and explain:

- Overall architectural pattern
- Directory and package structure
- Application entry points
- Architectural layers
- Responsibilities of each layer
- Communication between components
- Dependency management
- Dependency injection, if applicable
- Design patterns
- Data flow
- Application lifecycle
- Configuration management
- Error handling

Create an architecture diagram using Mermaid.

## 1.3. Functional Analysis

Identify:

- Main application purpose
- Core features
- Secondary features
- User roles, if applicable
- User interactions
- Business logic
- Validation rules
- CRUD operations
- Authentication and authorization, if applicable
- Data persistence
- API endpoints, if applicable
- User interface functionality
- Exceptional and edge-case behavior

Understand how each feature is implemented internally.

## 1.4. Database Analysis

If the project uses a database, investigate:

- Database engine
- Database schema
- Entities and models
- Relationships
- Primary and foreign keys
- Constraints
- Data access mechanisms
- Repositories
- Database initialization
- Migration mechanisms
- Sample data

Create an entity-relationship diagram using Mermaid.

## 1.5. Code Quality and Complexity Analysis

Evaluate:

- Number of source files
- Approximate lines of application code
- Number of classes and interfaces
- Number of architectural layers
- Number of database entities
- Number of relationships
- Number of services
- Number of controllers
- Number of API endpoints
- Number of UI screens
- Number of automated tests
- Business logic complexity
- Object-oriented programming principles
- SOLID principles
- Separation of concerns
- Maintainability
- Overall academic difficulty

Only include metrics that are applicable to the actual reference project.

Do not assume that a technology, architectural pattern, or feature exists. Verify everything directly from the repository.

Clearly distinguish between:

- Implemented functionality
- Partially implemented functionality
- Planned functionality

## 1.6. Run and Verify the Reference Project

Where technically possible:

- Install its dependencies.
- Configure its environment.
- Build the project.
- Start the application.
- Run its tests.
- Explore its functionality.
- Investigate runtime behavior.
- Verify its database interactions.

If something cannot be executed, document the reason and continue with static analysis.

**Do not modify the original reference repository.**

## 1.7. Produce a Reference Analysis Report

Create a detailed report:

`docs/REFERENCE_PROJECT_ANALYSIS.md`

The report must include:

- Executive summary
- Technology stack
- Architecture
- Functional requirements
- Database structure
- Implementation details
- Complexity metrics
- Strengths and weaknesses
- Academic expectations
- Architecture diagrams
- Conclusions

This report will serve as the technical benchmark for the new project.

---

# PHASE 2 — GENERATE ORIGINAL PROJECT IDEAS

Based on the completed reference analysis, propose five original semester project ideas.

Potential domains include, but are not limited to:

- University study room reservation
- Equipment rental management
- Sports facility booking
- Hotel reservation management
- Library management
- Vehicle rental management
- University laboratory management
- Event registration management
- Inventory management
- Photography studio equipment management

You are not restricted to these examples.

## 2.1. Project Idea Requirements

Each proposed project must:

- Solve a different real-world problem.
- Have comparable technical complexity.
- Use substantially the same technology stack.
- Demonstrate equivalent software engineering concepts.
- Have meaningful business logic.
- Be realistic for a university semester project.
- Be easy to demonstrate within 5–10 minutes.
- Be understandable enough for a student to explain during an oral examination.

## 2.2. Project Idea Evaluation

For each idea, provide:

1. Project name
2. Problem statement
3. Main features
4. Proposed entities
5. Business logic
6. Architectural approach
7. Technology stack
8. Estimated complexity
9. Similarities to the reference project
10. Differences from the reference project
11. Advantages and disadvantages
12. Presentation suitability

## 2.3. Project Comparison

Create a comparison table and rank the ideas according to:

- Similarity in technical complexity
- Originality
- Implementation feasibility
- Academic value
- Demonstration quality

Recommend the most suitable idea.

> **MANDATORY APPROVAL CHECKPOINT**
>
> Stop after completing the reference analysis and presenting the five project ideas.
>
> Wait for my approval and project selection before implementing the new application.

---

# PHASE 3 — PROJECT PLANNING AND ARCHITECTURE

After I approve a project idea, prepare a complete implementation plan.

## 3.1. Project Requirements

Define:

- Project objectives
- Functional requirements
- Non-functional requirements
- User roles, if applicable
- User stories
- Use cases
- Business rules
- Acceptance criteria
- Project scope
- Out-of-scope features

## 3.2. Technology Selection

Use the reference project's technology stack as the primary standard.

Preserve, wherever appropriate:

- Programming language
- Frameworks
- Database technology
- Build tools
- Architectural approach
- Testing tools
- Deployment approach
- Dependency management

Do not introduce unnecessary technologies merely to make the project appear more advanced.

If a technology must be replaced or updated because of compatibility, security, or availability issues, explain the reason.

## 3.3. Architecture Design

Design:

- Application architecture
- Package and directory structure
- Class responsibilities
- Database schema
- Entity relationships
- Service layer
- Data access layer
- Presentation layer
- API structure, if applicable
- Configuration management
- Validation and error handling
- Testing strategy

Create the following diagrams where applicable:

- System architecture diagram
- UML class diagram
- Entity-relationship diagram
- Use case diagram
- Sequence diagram for a core business operation

Use Mermaid for diagrams.

## 3.4. Complexity Matching

Create a comparison table between the reference project and the proposed project.

Compare:

- Technologies
- Architectural layers
- Entities
- Relationships
- Classes
- Services
- Controllers
- API endpoints
- UI screens
- Business rules
- Automated tests
- Estimated code size
- Overall implementation complexity

The new project should be approximately equivalent in complexity.

Do not artificially increase the number of files, classes, endpoints, or features simply to match numerical metrics.

**Prioritize equivalent engineering depth rather than exact numerical equality.**

## 3.5. Implementation Roadmap

Divide the development into logical milestones with:

- Objectives
- Implementation tasks
- Dependencies
- Expected deliverables
- Acceptance criteria
- Verification steps

Save the complete plan in:

`docs/IMPLEMENTATION_PLAN.md`

> **MANDATORY APPROVAL CHECKPOINT**
>
> Present the plan to me and wait for approval before proceeding.

---

# PHASE 4 — FULL PROJECT IMPLEMENTATION

After approval, implement the complete application from scratch in a separate project directory.

The implementation must be original.

Do not copy the reference project's source code or simply replace domain-specific names.

Use the reference repository only as a benchmark for architecture, technologies, and complexity.

## 4.1. Development Principles

Follow:

- Clean code principles
- Appropriate object-oriented programming practices
- SOLID principles where relevant
- Separation of concerns
- Consistent naming conventions
- Modular architecture
- Maintainable code
- Proper input validation
- Appropriate exception handling
- Secure configuration management
- Meaningful business logic

Avoid:

- Unnecessary abstractions
- Overengineering
- Excessive design patterns
- Unnecessary microservices
- Unnecessary external APIs
- Features that significantly exceed the reference project's complexity
- Dead code
- Placeholder implementations
- Hardcoded credentials
- Unused dependencies
- Unexplained complex code

The code should be professional but appropriate for a university-level semester project.

## 4.2. Implementation Workflow

Implement the project incrementally:

1. Initialize the project.
2. Configure dependencies and build tools.
3. Establish the architectural structure.
4. Implement database models and relationships.
5. Implement data persistence.
6. Implement business logic.
7. Implement application interfaces or API endpoints.
8. Implement the user interface, if applicable.
9. Implement validation and exception handling.
10. Add realistic demonstration data.
11. Implement automated tests.
12. Build and execute the application.
13. Resolve compilation and runtime errors.
14. Perform integration testing.
15. Refactor where necessary.
16. Complete documentation.

Adapt these steps to the actual technology stack.

## 4.3. Milestone Verification

After every major milestone:

- Build the project.
- Run relevant tests.
- Verify implemented functionality.
- Fix discovered errors.
- Update the implementation progress.

**Do not leave incomplete features or TODO placeholders in the final submission.**

---

# PHASE 5 — LOCAL DEVELOPMENT ENVIRONMENT

## 5.1. Development Environment

My development environment is:

| Component | Environment |
|---|---|
| Operating system | macOS |
| Processor architecture | Apple Silicon ARM64 |
| Package manager | Homebrew |
| Containerization | Docker, if required |

Ensure that the project can run locally in this environment.

Provide exact installation and execution commands.

## 5.2. Docker and Containerization

If Docker is used in the reference project or is necessary for the new application, provide appropriate Docker configuration.

Where applicable, include:

- Dockerfile
- Docker Compose configuration
- Environment variable template
- Database initialization
- Persistent volumes
- Service configuration

Do not introduce Docker solely because it is available if it is unnecessary for the project.

The project should be reproducible on another developer's computer.

---

# PHASE 6 — TESTING AND QUALITY ASSURANCE

Implement automated tests using the same testing technologies as the reference project wherever appropriate.

## 6.1. Automated Testing

Test:

- Core business logic
- Valid operations
- Invalid operations
- Input validation
- Boundary conditions
- Database operations
- Error handling
- Entity relationships
- API endpoints, if applicable
- Integration between components

## 6.2. Manual Testing

Perform manual end-to-end testing of the main application workflows.

Verify:

- Successful compilation
- Successful application startup
- Correct database initialization
- Correct feature behavior
- Proper error handling
- Successful test execution
- Reproducibility of installation instructions

**Never claim that a test passed unless it was actually executed successfully.**

## 6.3. Test Report

Create:

`docs/TEST_REPORT.md`

Include:

- Testing strategy
- Test cases
- Expected results
- Actual results
- Test execution commands
- Known limitations
- Final verification status

---

# PHASE 7 — DOCUMENTATION

Prepare comprehensive but understandable documentation.

## 7.1. README.md

Create a professional GitHub README containing:

- Project name
- Project overview
- Problem statement
- Main features
- Technology stack
- Software architecture
- Project structure
- Prerequisites
- Installation instructions
- Configuration instructions
- Database setup
- Application execution
- Testing instructions
- Example usage
- Screenshots, where possible
- Architecture diagrams
- Known limitations

A professor should be able to understand and run the project by reading the README alone.

## 7.2. Additional Documentation

Create the following files:

| File | Purpose |
|---|---|
| `docs/REFERENCE_PROJECT_ANALYSIS.md` | Complete analysis of the reference project |
| `docs/IMPLEMENTATION_PLAN.md` | Project requirements and implementation roadmap |
| `docs/ARCHITECTURE.md` | Software architecture and design decisions |
| `docs/DATABASE_DESIGN.md` | Database schema and entity relationships |
| `docs/TEST_REPORT.md` | Testing procedures and actual results |
| `docs/COMPLEXITY_COMPARISON.md` | Comparison with the reference project |
| `docs/DEVELOPER_GUIDE.md` | Technical explanation of the implementation |
| `docs/PRESENTATION_GUIDE.md` | Presentation content and demonstration plan |
| `docs/EXAM_PREPARATION.md` | Potential examination questions and answers |
| `docs/AI_ASSISTANCE.md` | Transparent documentation of AI assistance |

Adapt database-specific documentation if the project does not use a database.

The AI assistance document should accurately explain how AI was used in the analysis, planning, implementation, testing, and documentation of the project.

---

# PHASE 8 — HELP ME UNDERSTAND THE PROJECT

I must be able to explain and defend this project during an oral examination.

Do not treat me only as an end user. Treat me as a software engineering student who needs to understand the implementation.

## 8.1. Technical Understanding

In the developer guide, explain:

- What each directory does
- What each important class does
- Why each technology was selected
- Why the architectural pattern was selected
- How components communicate
- How the application starts
- How data flows through the application
- How business logic is executed
- How the database works
- How dependencies are managed
- How errors are handled
- How automated tests work

## 8.2. Source Code Walkthrough

Provide step-by-step explanations of at least three important application workflows, tracing execution through the actual source code.

Reference real:

- File paths
- Class names
- Method names

Explain important technical concepts in beginner-friendly language before introducing more advanced details.

---

# PHASE 9 — PRESENTATION PREPARATION

My professor requires a 5–10-minute presentation demonstrating functionality, architecture, and implementation.

Prepare an approximately 8-minute presentation.

## 9.1. Presentation Timeline

| Time | Topic |
|---|---|
| 0:00–0:45 | Project introduction and problem statement |
| 0:45–1:30 | Technology stack |
| 1:30–3:00 | Software architecture and database design |
| 3:00–5:30 | Live application demonstration |
| 5:30–7:00 | Important implementation details and source code |
| 7:00–7:30 | Testing and validation |
| 7:30–8:00 | Conclusion |

## 9.2. Presentation Deliverables

Prepare:

- Slide-by-slide presentation content
- Speaker notes
- Live demonstration scenario
- Exact features to demonstrate
- Source files to show
- Important methods to explain
- Commands to execute
- Sample data to use
- Backup demonstration plan in case of technical problems

Ensure the presentation reflects the actual completed application rather than hypothetical features.

---

# PHASE 10 — ORAL EXAM PREPARATION

Generate at least 30 potential questions my professor could ask about the project.

## 10.1. Examination Topics

Include questions about:

- Programming language
- Frameworks
- Architecture
- Object-oriented programming
- Design patterns
- Database design
- Entity relationships
- Business logic
- Dependency management
- Application lifecycle
- Validation
- Exception handling
- Testing
- Docker, if applicable
- Implementation decisions
- Differences from the reference project
- Limitations
- Future improvements

## 10.2. Answer Structure

For each question, provide:

1. A short answer suitable for an oral examination
2. A detailed technical explanation
3. Relevant source code references
4. A practical example from the project

## 10.3. Source Code Study Guide

Identify the ten most important source files I should study before the presentation.

---

# PHASE 11 — GITHUB PREPARATION

Prepare the project for publication on GitHub.

## 11.1. Repository Quality

Ensure:

- Appropriate `.gitignore`
- Clean repository structure
- Complete README
- No exposed credentials
- No API keys
- No unnecessary generated files
- No machine-specific absolute paths
- No unnecessary build artifacts
- Reproducible configuration
- Meaningful Git commit history

## 11.2. Version Control

Create meaningful commits as development milestones are completed.

Do not fabricate historical commit dates or falsely attribute authorship.

## 11.3. Repository Publication

Provide the exact Git commands necessary to publish the completed project to my GitHub account.

> **MANDATORY APPROVAL CHECKPOINT**
>
> Do not publish the repository remotely until I explicitly approve publication.

---

# PHASE 12 — FINAL AUDIT

Before declaring the project complete, perform a comprehensive final audit.

Compare the completed project against the reference ParkingManagementSystem.

## 12.1. Final Verification Checklist

- [ ] Comparable technology stack
- [ ] Comparable architectural complexity
- [ ] Comparable functional scope
- [ ] Comparable business logic complexity
- [ ] Original application domain
- [ ] Original implementation
- [ ] Successful build
- [ ] Successful execution
- [ ] Automated test results
- [ ] Complete documentation
- [ ] GitHub readiness
- [ ] Presentation readiness
- [ ] Oral examination readiness

## 12.2. Final Comparison Report

Create a final comparison report in:

`docs/COMPLEXITY_COMPARISON.md`

Provide an evidence-based assessment of whether the project meets the professor's requirements.

Identify any remaining differences, weaknesses, or limitations.

If the project is significantly simpler or more complex than the reference project, adjust its scope accordingly.

---

# GLOBAL OPERATING RULES

Throughout the entire process:

1. Never make assumptions about the reference repository without inspecting it.
2. Do not start implementation before completing the reference analysis and receiving my project selection.
3. Do not modify the original reference repository.
4. Do not copy the original application's implementation.
5. Prioritize functionality, correctness, and maintainability.
6. Use terminal commands and development tools to verify your work.
7. Fix errors instead of merely describing them.
8. Do not claim successful execution without evidence.
9. Keep the application appropriate for a university semester project.
10. Explain significant architectural and technical decisions.
11. Maintain documentation throughout development.
12. Keep the application understandable enough for me to defend during an examination.
13. Use English for source code, comments, documentation, and user-facing application text.
14. Avoid paid services and unnecessary external dependencies.
15. Request my approval before making major scope or technology changes.
16. Respect the reference repository's license.
17. Never expose credentials or personal information.
18. Do not publish anything remotely without my approval.

---

# STARTING INSTRUCTION

**Begin with Phase 1.**

Clone the reference repository into a separate analysis directory and perform a comprehensive investigation of its:

- Source code
- Architecture
- Dependencies
- Functionality
- Database structure
- Tests
- Complexity

Then complete Phase 2 and present five original project ideas based on your findings.

**Do not create the new application yet.**

Your first deliverable should contain:

- [ ] Complete reference project analysis
- [ ] Five original project ideas
- [ ] Project idea comparison table
- [ ] Recommended project and justification

> **STOP CONDITION**
>
> After completing Phase 1 and Phase 2, stop execution.
>
> Wait for my explicit approval and project selection before proceeding to Phase 3.